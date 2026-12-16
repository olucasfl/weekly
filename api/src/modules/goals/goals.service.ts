import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { assertOwnCategory } from '../categories/categories.service.js';
import { storageWeekOfWeekStart } from '../../../../shared/src/dates.js';
import { agendaIdsOf, requireMember, requireRole, roleCan, type Role } from '../agendas/access.js';
import { registrar, type LogAction } from '../agendas/agendaLog.service.js';
import { actorOf, diffCampos, type Via } from '../agendas/itemLog.js';

/** Quais metas a pessoa enxerga: a Pessoal dela + as das agendas onde é membro (ou só um recorte). */
async function goalScope(userId: string, agenda: string) {
  if (agenda === 'personal') return { userId, agendaId: null };
  if (agenda !== 'all') {
    await requireMember(userId, agenda);
    return { agendaId: agenda };
  }
  const ids = await agendaIdsOf(userId);
  return { OR: [{ userId, agendaId: null }, { agendaId: { in: ids } }] };
}

export async function listGoals(userId: string, weekStart: string, opts: { agenda?: string } = {}) {
  // O progresso é gravado por semana-segunda (ver storageWeekOfWeekStart). Quem usa a
  // semana começando no domingo manda um domingo aqui, e sem normalizar a contagem era
  // lida de uma chave que ninguém escreve — a barra da meta ficava parada em zero.
  const storageWeek = storageWeekOfWeekStart(weekStart);
  // Padrão `personal`: o Progresso, o dashboard e o MCP continuam vendo só a Pessoal.
  const scope = await goalScope(userId, opts.agenda ?? 'personal');

  // Metas recorrentes (weekStart IS NULL) + metas de uma semana só. O `in` com as duas
  // chaves é compatibilidade: metas criadas antes desta correção podem ter sido gravadas
  // com o domingo que o front mandou.
  const goals = await prisma.goal.findMany({
    where: {
      AND: [scope, { OR: [{ weekStart: null }, { weekStart: { in: [weekStart, storageWeek] } }] }],
    },
    include: {
      category: { select: { id: true, name: true, color: true } },
      agenda: { select: { id: true, name: true, color: true } },
      user: { select: { id: true, name: true } },
      // Meta compartilhada tem UM contador só, na linha de quem a criou.
      progresses: { where: { weekStart: storageWeek } },
    },
    orderBy: [{ weekStart: 'asc' }, { id: 'asc' }],
  });

  const meus = await prisma.agendaMember.findMany({ where: { userId }, select: { agendaId: true, role: true } });
  const papel = new Map(meus.map((m) => [m.agendaId, m.role as Role]));

  return goals.map((g) => {
    const count = g.progresses.find((p) => p.userId === g.userId)?.count ?? 0;
    const role = g.agendaId ? papel.get(g.agendaId) : undefined;
    const mine = g.userId === userId;
    return {
      id:         g.id,
      title:      g.title,
      target:     g.target,
      weekStart:  g.weekStart,
      recurring:  g.weekStart === null,
      categoryId: g.categoryId,
      category:   g.category,
      count,
      done:       count >= g.target,
      agenda:     g.agenda,
      createdBy:  { id: g.user.id, name: g.user.name, isMe: mine },
      canMark:    !g.agendaId || roleCan(role, 'mark'),
      canEdit:    !g.agendaId || roleCan(role, mine ? 'editOwn' : 'editAny'),
    };
  });
}

type GoalInput = { title: string; target: number; weekStart?: string | null; categoryId?: string | null; agendaId?: string | null };

export async function createGoal(userId: string, input: GoalInput, ctx: { via?: Via } = {}) {
  if (input.agendaId) {
    await requireRole(userId, input.agendaId, 'create');
    // A categoria é pessoal e o contador automático só existe na Pessoal.
    if (input.categoryId) throw Object.assign(new Error('Meta de agenda compartilhada não usa categoria.'), { statusCode: 400 });
  } else {
    await assertOwnCategory(userId, input.categoryId);
  }
  const goal = await prisma.goal.create({
    data: {
      userId,
      title:      input.title,
      target:     input.target,
      weekStart:  input.weekStart ? storageWeekOfWeekStart(input.weekStart) : null,
      categoryId: input.agendaId ? null : input.categoryId ?? null,
      agendaId:   input.agendaId ?? null,
    },
    include: { category: { select: { id: true, name: true, color: true } } },
  });
  if (goal.agendaId) await logMeta(userId, goal.agendaId, goal.id, 'meta.criada', `criou a meta "${goal.title}"`, ctx.via);
  return goal;
}

async function logMeta(userId: string, agendaId: string, goalId: string, action: LogAction, summary: string, via?: Via, changes?: Record<string, unknown>) {
  await registrar({ agendaId, actor: await actorOf(userId), action, via, summary, goalId, changes });
}

/** Acha a meta e confere o que a pessoa pode fazer: Pessoal = só dela; de agenda = pelo papel. */
async function goalFor(userId: string, id: string, action: 'mark' | 'edit') {
  const goal = await prisma.goal.findFirst({ where: { id } });
  if (!goal) throw notFound('Meta não encontrada');
  if (!goal.agendaId) {
    if (goal.userId !== userId) throw notFound('Meta não encontrada');
    return goal;
  }
  const role = await requireMember(userId, goal.agendaId);   // não-membro: 404
  const ok = action === 'mark' ? roleCan(role, 'mark') : roleCan(role, goal.userId === userId ? 'editOwn' : 'editAny');
  if (!ok) throw Object.assign(new Error('Você não tem permissão para isso nesta agenda.'), { statusCode: 403 });
  return goal;
}

export async function updateGoal(
  userId: string,
  id: string,
  input: { title?: string; target?: number; categoryId?: string | null },
  ctx: { via?: Via } = {},
) {
  const existing = await goalFor(userId, id, 'edit');
  if (existing.agendaId) {
    if (input.categoryId) throw Object.assign(new Error('Meta de agenda compartilhada não usa categoria.'), { statusCode: 400 });
  } else {
    await assertOwnCategory(userId, input.categoryId);
  }
  const goal = await prisma.goal.update({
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
  if (existing.agendaId) {
    const changes = diffCampos(existing as unknown as Record<string, unknown>, input as Record<string, unknown>, ['title', 'target']);
    await logMeta(userId, existing.agendaId, id, 'meta.editada', `editou a meta "${goal.title}"`, ctx.via, changes);
  }
  return goal;
}

export async function deleteGoal(userId: string, id: string, ctx: { via?: Via } = {}) {
  const existing = await goalFor(userId, id, 'edit');
  await prisma.goal.delete({ where: { id } });
  if (existing.agendaId) await logMeta(userId, existing.agendaId, id, 'meta.apagada', `apagou a meta "${existing.title}"`, ctx.via);
  return { success: true };
}

export async function updateGoalProgress(
  userId: string,
  goalId: string,
  displayWeekStart: string,
  count: number,
  ctx: { via?: Via } = {},
) {
  const goal = await goalFor(userId, goalId, 'mark');
  // Meta compartilhada: o contador é um só, na linha de quem criou a meta.
  const ownerId = goal.userId;

  // Mesma normalização da leitura: o contador manual e o contador automático do
  // `syncGoalProgress` precisam cair na mesma linha.
  const weekStart = storageWeekOfWeekStart(displayWeekStart);
  const clamped = Math.max(0, Math.min(count, goal.target));

  await prisma.$executeRaw`
    INSERT INTO "GoalProgress" ("id", "userId", "goalId", "weekStart", "count")
    VALUES (${crypto.randomUUID()}, ${ownerId}, ${goalId}, ${weekStart}, ${clamped})
    ON CONFLICT ("userId", "goalId", "weekStart") DO UPDATE SET "count" = ${clamped}
  `;
  if (goal.agendaId) {
    await logMeta(userId, goal.agendaId, goalId, 'meta.contagem', `marcou ${clamped}/${goal.target} em "${goal.title}"`, ctx.via);
  }

  return { goalId, weekStart, count: clamped, done: clamped >= goal.target };
}

export async function getGoalsSummary(userId: string, weekStart: string) {
  const goals = await listGoals(userId, weekStart);
  const total     = goals.length;
  const completed = goals.filter((g) => g.done).length;
  return { total, completed, percent: total > 0 ? Math.round((completed / total) * 100) : 0 };
}
