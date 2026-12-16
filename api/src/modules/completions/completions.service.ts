import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { storageWeekOfDate } from '../../../../shared/src/dates.js';
import { requireItemMark } from '../agendas/access.js';
import { logItem, type Via } from '../agendas/itemLog.js';

// Advances (or reverts) the progress of any goal linked to the completed task's category,
// for the week the occurrence falls in — so finishing a routine in a category with an active
// goal moves that goal forward without the user having to open the Metas screen at all.
async function syncGoalProgress(userId: string, taskId: string, date: string, delta: 1 | -1) {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { categoryId: true } });
  if (!task?.categoryId) return;

  // A chave de armazenamento de GoalProgress é SEMPRE a segunda-feira, mesmo para quem
  // usa a semana começando no domingo. Quem lê (`/goals?weekStart=`) normaliza igual —
  // era o bug nº 2 da §1.5: com "semana começa no domingo" ligado, concluir a rotina
  // gravava o progresso numa chave que a tela nunca pedia e a barra não andava.
  const weekStart = storageWeekOfDate(date);
  const goals = await prisma.goal.findMany({
    where: { userId, agendaId: null, categoryId: task.categoryId, OR: [{ weekStart: null }, { weekStart }] },
    include: { progresses: { where: { userId, weekStart } } },
  });

  for (const goal of goals) {
    const current = goal.progresses[0]?.count ?? 0;
    const next = Math.max(0, Math.min(current + delta, goal.target));
    if (next === current) continue;
    await prisma.$executeRaw`
      INSERT INTO "GoalProgress" ("id", "userId", "goalId", "weekStart", "count")
      VALUES (${crypto.randomUUID()}, ${userId}, ${goal.id}, ${weekStart}, ${next})
      ON CONFLICT ("userId", "goalId", "weekStart") DO UPDATE SET "count" = ${next}
    `;
  }
}

/**
 * Quem pode marcar o item — e **de quem é a marcação**.
 *
 * O estado de "feito" é um só por (item, dia) e fica sempre na linha do **criador**
 * (`Completion.userId` = dono do item). Assim, numa agenda compartilhada, "concluído"
 * vale para todo mundo, e `doneById`/`doneAt` dizem quem foi. Item só da Pessoal é o
 * caso particular em que quem marca e o dono são a mesma pessoa.
 * Papel "Ver" não marca (403); quem não enxerga o item recebe 404.
 */
async function ownerForMark(actorId: string, taskId: string) {
  const acc = await requireItemMark(actorId, taskId);
  return acc;
}

export async function markCompletion(
  actorId: string,
  taskId: string,
  date: string,
  done: boolean,
  options: { resetSteps?: boolean; via?: Via } = {},
) {
  const { resetSteps = true } = options;
  const acc = await ownerForMark(actorId, taskId);
  const userId = acc.ownerId;
  // Task com checklist só pode ser marcada como feita quando todas as etapas daquele dia
  // já estiverem concluídas — protege tanto o fluxo de step (toggleStepCompletion) quanto
  // quem chamar PUT /completions direto tentando pular o checklist.
  if (done) {
    const steps = await prisma.taskStep.findMany({ where: { taskId }, select: { id: true } });
    if (steps.length > 0) {
      const stepCompletions = await prisma.stepCompletion.findMany({
        where: { userId, date, taskStepId: { in: steps.map((s) => s.id) } },
        select: { taskStepId: true, done: true },
      });
      const doneIds = new Set(stepCompletions.filter((c) => c.done).map((c) => c.taskStepId));
      const allStepsDone = steps.every((s) => doneIds.has(s.id));
      if (!allStepsDone) {
        throw new Error('Conclua todas as etapas primeiro');
      }
    }
  }

  const existing = await prisma.completion.findUnique({
    where: { userId_taskId_date: { userId, taskId, date } },
  });
  const wasDone = existing?.done ?? false;

  const completion = await prisma.completion.upsert({
    where: { userId_taskId_date: { userId, taskId, date } },
    create: { userId, taskId, date, done, skipped: false, doneById: done ? actorId : null, doneAt: done ? new Date() : null },
    update: { done, doneById: done ? actorId : null, doneAt: done ? new Date() : null },
  });
  if (done !== wasDone) {
    await logItem({
      userId: actorId, agendaIds: acc.agendaIds, taskId, via: options.via,
      action: done ? 'marcacao.concluida' : 'marcacao.desfeita',
      summary: `${done ? 'concluiu' : 'desfez'} "${acc.title}"`,
      changes: { date: { de: null, para: date } },
    });
  }

  // Only sync on an actual flip — repeated calls with the same value (e.g. a retried
  // request) must not double-count the linked goal's progress.
  if (done !== wasDone) {
    await syncGoalProgress(userId, taskId, date, done ? 1 : -1);
  }

  // Desfazer o "feito" também desfaz as etapas — senão o badge de progresso do checklist
  // fica inconsistente com o estado "não feito" do pai. No-op quando a task não tem etapas.
  // resetSteps=false quando quem chamou foi toggleStepCompletion: ali o pai só está virando
  // "não feito" como efeito colateral de UMA etapa ter sido desmarcada, então as outras etapas
  // não podem ser resetadas junto (senão desmarcar 1 de N etapas desmarcava todas as N).
  if (!done && resetSteps) {
    await prisma.stepCompletion.updateMany({
      where: { userId, date, taskStep: { taskId } },
      data: { done: false },
    });
  }

  return completion;
}

export async function skipOccurrence(actorId: string, taskId: string, date: string, skipped: boolean, ctx: { via?: Via } = {}) {
  const acc = await ownerForMark(actorId, taskId);
  const userId = acc.ownerId;
  await logItem({
    userId: actorId, agendaIds: acc.agendaIds, taskId, via: ctx.via, action: 'marcacao.pulada',
    summary: `${skipped ? 'pulou' : 'desfez o pulo de'} "${acc.title}" em ${date}`,
  });
  return prisma.completion.upsert({
    where: { userId_taskId_date: { userId, taskId, date } },
    create: { userId, taskId, date, done: false, skipped },
    // Desfazer o pulo também desfaz o "apagar só este dia" (é o que o Desfazer do
    // aviso chama). Pular de novo NÃO apaga o dia: só `deleteTask` liga `removed`.
    update: skipped ? { skipped: true } : { skipped: false, removed: false },
  });
}

/**
 * Marcações de um conjunto de itens — de quem for o dono de cada um. Em agenda
 * compartilhada o estado vive na linha do criador, então filtrar só pelo `userId`
 * de quem olha esconderia o que os outros concluíram.
 */
export async function getCompletionsForTasks(ownerIds: string[], taskIds: string[], from: string, to: string) {
  if (taskIds.length === 0) return [];
  return prisma.completion.findMany({
    where: { userId: { in: ownerIds }, taskId: { in: taskIds }, date: { gte: from, lte: to } },
  });
}

export async function getStepCompletionsForTasks(ownerIds: string[], taskIds: string[], from: string, to: string) {
  if (taskIds.length === 0) return [];
  return prisma.stepCompletion.findMany({
    where: { userId: { in: ownerIds }, taskStep: { taskId: { in: taskIds } }, date: { gte: from, lte: to } },
  });
}

export async function getCompletionsForRange(userId: string, from: string, to: string) {
  return prisma.completion.findMany({
    where: { userId, date: { gte: from, lte: to } },
  });
}

export async function getStepCompletionsForRange(userId: string, from: string, to: string) {
  return prisma.stepCompletion.findMany({
    where: { userId, date: { gte: from, lte: to } },
  });
}

export async function toggleStepCompletion(actorId: string, taskId: string, stepId: string, date: string, done: boolean) {
  const acc = await ownerForMark(actorId, taskId);
  const userId = acc.ownerId;
  const step = await prisma.taskStep.findFirst({ where: { id: stepId, taskId } });
  if (!step) throw notFound('Etapa não encontrada');

  await prisma.stepCompletion.upsert({
    where: { userId_taskStepId_date: { userId, taskStepId: stepId, date } },
    create: { userId, taskStepId: stepId, date, done },
    update: { done },
  });

  const allSteps = await prisma.taskStep.findMany({ where: { taskId }, select: { id: true } });
  const stepCompletions = await prisma.stepCompletion.findMany({
    where: { userId, date, taskStepId: { in: allSteps.map((s) => s.id) } },
    select: { taskStepId: true, done: true },
  });
  const doneIds = new Set(stepCompletions.filter((c) => c.done).map((c) => c.taskStepId));
  const allDone = allSteps.length > 0 && allSteps.every((s) => doneIds.has(s.id));

  const existingCompletion = await prisma.completion.findUnique({
    where: { userId_taskId_date: { userId, taskId, date } },
  });
  const wasDone = existingCompletion?.done ?? false;
  if (allDone !== wasDone) {
    await markCompletion(actorId, taskId, date, allDone, { resetSteps: false });
  }

  return { success: true, allDone };
}
