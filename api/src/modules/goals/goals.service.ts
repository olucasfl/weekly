import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { assertOwnCategory } from '../categories/categories.service.js';
import { storageWeekOfWeekStart } from '../../../../shared/src/dates.js';

export async function listGoals(userId: string, weekStart: string) {
  // O progresso é gravado por semana-segunda (ver storageWeekOfWeekStart). Quem usa a
  // semana começando no domingo manda um domingo aqui, e sem normalizar a contagem era
  // lida de uma chave que ninguém escreve — a barra da meta ficava parada em zero.
  const storageWeek = storageWeekOfWeekStart(weekStart);

  // Metas recorrentes (weekStart IS NULL) + metas de uma semana só. O `in` com as duas
  // chaves é compatibilidade: metas criadas antes desta correção podem ter sido gravadas
  // com o domingo que o front mandou.
  const goals = await prisma.goal.findMany({
    where: {
      userId,
      OR: [{ weekStart: null }, { weekStart: { in: [weekStart, storageWeek] } }],
    },
    include: {
      category: { select: { id: true, name: true, color: true } },
      progresses: { where: { userId, weekStart: storageWeek } },
    },
    orderBy: [{ weekStart: 'asc' }, { id: 'asc' }],
  });

  return goals.map((g) => ({
    id:         g.id,
    title:      g.title,
    target:     g.target,
    weekStart:  g.weekStart,
    recurring:  g.weekStart === null,
    categoryId: g.categoryId,
    category:   g.category,
    count:      g.progresses[0]?.count ?? 0,
    done:       (g.progresses[0]?.count ?? 0) >= g.target,
  }));
}

export async function createGoal(
  userId: string,
  input: { title: string; target: number; weekStart?: string | null; categoryId?: string | null },
) {
  await assertOwnCategory(userId, input.categoryId);
  return prisma.goal.create({
    data: {
      userId,
      title:      input.title,
      target:     input.target,
      weekStart:  input.weekStart ? storageWeekOfWeekStart(input.weekStart) : null,
      categoryId: input.categoryId ?? null,
    },
    include: { category: { select: { id: true, name: true, color: true } } },
  });
}

export async function updateGoal(
  userId: string,
  id: string,
  input: { title?: string; target?: number; categoryId?: string | null },
) {
  const existing = await prisma.goal.findFirst({ where: { id, userId } });
  if (!existing) throw notFound('Meta não encontrada');
  await assertOwnCategory(userId, input.categoryId);
  return prisma.goal.update({
    where: { id },
    data: {
      title:      input.title,
      target:     input.target,
      // Omitido = não mexe. Antes `undefined ?? null` zerava a categoria a cada
      // edição parcial (um PATCH só com o título tirava a meta da categoria).
      categoryId: input.categoryId !== undefined ? input.categoryId : undefined,
    },
    include: { category: { select: { id: true, name: true, color: true } } },
  });
}

export async function deleteGoal(userId: string, id: string) {
  const existing = await prisma.goal.findFirst({ where: { id, userId } });
  if (!existing) throw notFound('Meta não encontrada');
  await prisma.goal.delete({ where: { id } });
  return { success: true };
}

export async function updateGoalProgress(
  userId: string,
  goalId: string,
  displayWeekStart: string,
  count: number,
) {
  const goal = await prisma.goal.findFirst({ where: { id: goalId, userId } });
  if (!goal) throw notFound('Meta não encontrada');

  // Mesma normalização da leitura: o contador manual e o contador automático do
  // `syncGoalProgress` precisam cair na mesma linha.
  const weekStart = storageWeekOfWeekStart(displayWeekStart);
  const clamped = Math.max(0, Math.min(count, goal.target));

  await prisma.$executeRaw`
    INSERT INTO "GoalProgress" ("id", "userId", "goalId", "weekStart", "count")
    VALUES (${crypto.randomUUID()}, ${userId}, ${goalId}, ${weekStart}, ${clamped})
    ON CONFLICT ("userId", "goalId", "weekStart") DO UPDATE SET "count" = ${clamped}
  `;

  return { goalId, weekStart, count: clamped, done: clamped >= goal.target };
}

export async function getGoalsSummary(userId: string, weekStart: string) {
  const goals = await listGoals(userId, weekStart);
  const total     = goals.length;
  const completed = goals.filter((g) => g.done).length;
  return { total, completed, percent: total > 0 ? Math.round((completed / total) * 100) : 0 };
}
