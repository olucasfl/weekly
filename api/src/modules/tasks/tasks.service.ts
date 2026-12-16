import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { assertOwnCategory } from '../categories/categories.service.js';
import { addDaysISO, todayISO } from '../../../../shared/src/dates.js';

export type TaskStepInput = { id?: string; title: string };

export type TaskRecord = {
  id: string;
  userId: string;
  title: string;
  type: 'RECURRING' | 'SCHEDULED';
  weekdays: number[];
  date?: string;
  endDate?: string | null;
  startTime: string;
  endTime?: string;
  reminder: boolean;
  reminderMin: number;
  active: boolean;
  notes?: string | null;
  categoryId?: string | null;
  recurrenceType?: string;
  biweeklyAnchor?: string | null;
  monthlyDay?: number | null;
  monthlyWeekday?: number | null;
  monthlyWeek?: number | null;
  important?: boolean;
  countdownDays?: number | null;
  yearlyMonth?: number | null;
  pausedUntil?: string | null;
};

/**
 * O que a pessoa criou. Feriado nasce com `externalSource: "holiday"`, e o
 * `@default("manual")` do schema marca todo o resto — por isso o filtro é por
 * igualdade, não por nulo: a coluna nunca é nula.
 */
const MANUAL = 'manual';
/**
 * Os itens do usuário.
 *
 * `includeExternal: false` deixa de fora o que veio de integração (hoje, os
 * feriados). A Agenda pede assim: ali a pessoa gerencia o que ela criou, e um
 * feriado não se edita nem se apaga — aparecia com lápis e lixeira que não
 * faziam nada, e ainda empurrava os itens de verdade para fora da tela. A
 * SEMANA continua recebendo tudo: é lá que o feriado tem de aparecer.
 */
export async function listTasks(
  userId: string,
  type?: 'RECURRING' | 'SCHEDULED',
  includeDeleted = false,
  { includeExternal = true }: { includeExternal?: boolean } = {},
) {
  return prisma.task.findMany({
    where: {
      userId,
      ...(type ? { type } : {}),
      ...(!includeDeleted ? { deletedAt: null } : {}),
      ...(!includeExternal ? { externalSource: MANUAL } : {}),
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    include: {
      category: { select: { id: true, name: true, color: true } },
      steps: { orderBy: { order: 'asc' }, select: { id: true, title: true } },
    },
  });
}

export async function createTask(userId: string, input: Omit<TaskRecord, 'id' | 'userId'> & { steps?: TaskStepInput[] }) {
  await assertOwnCategory(userId, input.categoryId);
  return prisma.task.create({
    data: {
      userId,
      title: input.title,
      type: input.type,
      weekdays: input.weekdays ?? [],
      date: input.date ?? null,
      endDate: input.endDate ?? null,
      startTime: input.startTime,
      endTime: input.endTime ?? null,
      reminder: input.reminder,
      reminderMin: input.reminderMin,
      active: input.active,
      notes: input.notes ?? '',
      categoryId: input.categoryId ?? null,
      recurrenceType: input.recurrenceType ?? 'weekly',
      biweeklyAnchor: input.biweeklyAnchor ?? null,
      monthlyDay: input.monthlyDay ?? null,
      monthlyWeekday: input.monthlyWeekday ?? null,
      monthlyWeek: input.monthlyWeek ?? null,
      important: input.important ?? false,
      countdownDays: input.countdownDays ?? null,
      yearlyMonth: input.yearlyMonth ?? null,
      pausedUntil: input.pausedUntil ?? null,
      ...(input.steps && input.steps.length > 0
        ? { steps: { create: input.steps.map((s, i) => ({ userId, title: s.title, order: i })) } }
        : {}),
    },
  });
}

export async function updateTask(userId: string, id: string, input: Partial<TaskRecord> & { steps?: TaskStepInput[] }) {
  const existing = await prisma.task.findFirst({ where: { id, userId } });
  if (!existing) throw notFound('Tarefa não encontrada');
  await assertOwnCategory(userId, input.categoryId);

  // Passos preservam identidade: quem já tem id é update (mantém o histórico de
  // StepCompletion), quem não tem é create, e quem sumiu da lista é deleteMany —
  // evita apagar/recriar tudo só porque uma etapa foi renomeada.
  const stepsWrite = input.steps !== undefined
    ? {
        steps: {
          deleteMany: (() => {
            const keepIds = input.steps!.filter((s) => s.id).map((s) => s.id!);
            return keepIds.length > 0 ? { id: { notIn: keepIds } } : {};
          })(),
          update: input.steps!
            .map((s, i) => ({ s, i }))
            .filter(({ s }) => s.id)
            .map(({ s, i }) => ({ where: { id: s.id! }, data: { title: s.title, order: i } })),
          create: input.steps!
            .map((s, i) => ({ s, i }))
            .filter(({ s }) => !s.id)
            .map(({ s, i }) => ({ userId, title: s.title, order: i })),
        },
      }
    : {};

  return prisma.task.update({
    where: { id },
    data: {
      title:          input.title,
      type:           input.type,
      weekdays:       input.weekdays,
      date:           input.date           !== undefined ? (input.date           ?? null) : undefined,
      endDate:        input.endDate        !== undefined ? (input.endDate        ?? null) : undefined,
      startTime:      input.startTime,
      endTime:        input.endTime        !== undefined ? (input.endTime        ?? null) : undefined,
      reminder:       input.reminder,
      reminderMin:    input.reminderMin,
      active:         input.active,
      notes:          input.notes          !== undefined ? (input.notes          ?? null) : undefined,
      categoryId:     input.categoryId     !== undefined ? (input.categoryId     ?? null) : undefined,
      recurrenceType: input.recurrenceType,
      biweeklyAnchor: input.biweeklyAnchor !== undefined ? (input.biweeklyAnchor ?? null) : undefined,
      monthlyDay:     input.monthlyDay     !== undefined ? (input.monthlyDay     ?? null) : undefined,
      monthlyWeekday: input.monthlyWeekday !== undefined ? (input.monthlyWeekday ?? null) : undefined,
      monthlyWeek:    input.monthlyWeek    !== undefined ? (input.monthlyWeek    ?? null) : undefined,
      important:      input.important,
      countdownDays:  input.countdownDays  !== undefined ? (input.countdownDays  ?? null) : undefined,
      yearlyMonth:    input.yearlyMonth    !== undefined ? (input.yearlyMonth    ?? null) : undefined,
      pausedUntil:    input.pausedUntil    !== undefined ? (input.pausedUntil    ?? null) : undefined,
      ...stepsWrite,
    },
  });
}

/** O que a remoção alcança — ver `ScopeDialog` no front e o §6.12 do guia visual. */
export type DeleteScope = 'one' | 'forward' | 'all';

/**
 * Apaga com escopo (F11).
 *
 * Antes era sempre "de hoje em diante", sem pergunta: quem quisesse tirar a academia
 * de UMA terça não tinha como — ou perdia o histórico, ou perdia a rotina daí para a
 * frente.
 *
 *  - `one`      a ocorrência daquele dia SOME da Semana (`removed`, que vem junto com
 *               `skipped`, então progresso e push a tratam como pulada). Não é o mesmo
 *               que "pulei": pular deixa o cartão na tela, com chip, de propósito;
 *               apagar um dia não pode deixar nada. O motor não muda — o corte é em
 *               `week.service`.
 *  - `forward`  `deletedAt = véspera`, porque `notDeleted` mantém a data igual e só
 *               esconde o que vem **depois** dela. Com a véspera, o corte cai no dia
 *               pedido, que é o que "deste dia em diante" quer dizer.
 *  - `all`      remoção de verdade. Completion, ExtraOccurrence e TaskStep saem junto
 *               por cascade no schema. É a única opção para evento de data única.
 */
export async function deleteTask(
  userId: string,
  id: string,
  scope: DeleteScope = 'forward',
  date?: string,
) {
  const existing = await prisma.task.findFirst({ where: { id, userId } });
  if (!existing) throw notFound('Tarefa não encontrada');

  if (scope === 'all') {
    await prisma.task.delete({ where: { id } });
    return { success: true, scope };
  }

  if (scope === 'one') {
    if (!date) throw Object.assign(new Error('Data obrigatória para apagar só um dia'), { statusCode: 400 });
    await prisma.completion.upsert({
      where: { userId_taskId_date: { userId, taskId: id, date } },
      // `removed` faz o dia SUMIR da Semana; `skipped` junto mantém progresso,
      // streak e push tratando-o como pulado, sem mexer em nenhum deles.
      create: { userId, taskId: id, date, done: false, skipped: true, removed: true },
      update: { skipped: true, done: false, removed: true },
    });
    return { success: true, scope };
  }

  const from = date ?? todayISO();
  await prisma.task.update({ where: { id }, data: { deletedAt: addDaysISO(from, -1) } });
  return { success: true, scope };
}

// Limpa de uma vez a lista de "Passados" da aba Eventos. É o mesmo soft-delete do
// deleteTask (deletedAt = hoje), então as ocorrências já passadas continuam no dia
// delas na Semana — só o evento sai da listagem.
export async function deletePastEvents(userId: string) {
  const today = todayISO();
  const events = await prisma.task.findMany({
    where: { userId, type: 'SCHEDULED', deletedAt: null },
    select: { id: true, date: true, endDate: true },
  });
  // O "fim" de um evento multi-dia é o endDate; sem ele, a própria data. Filtro em JS
  // porque esse coalesce não sai limpo no where do Prisma e a lista é pequena.
  const pastIds = events.filter((e) => (e.endDate ?? e.date ?? '') < today).map((e) => e.id);
  if (pastIds.length > 0) {
    await prisma.task.updateMany({ where: { id: { in: pastIds }, userId }, data: { deletedAt: today } });
  }
  return { success: true, count: pastIds.length };
}

export async function addExtraOccurrence(userId: string, taskId: string, date: string) {
  const existing = await prisma.task.findFirst({ where: { id: taskId, userId } });
  if (!existing) throw notFound('Tarefa não encontrada');

  // B8: `upsert` pelo índice único que o schema já declara, no lugar do
  // `INSERT … ON CONFLICT` cru. O SQL à mão passava por fora do client — nome de
  // coluna errado só aparecia em produção, e o tipo de retorno era `any`.
  await prisma.extraOccurrence.upsert({
    where: { userId_taskId_date: { userId, taskId, date } },
    create: { userId, taskId, date },
    update: {},
  });

  // Se o dia estava pulado, despula: pedir o item de volta neste dia é o oposto de
  // tê-lo tirado dele. `updateMany` porque pode não existir Completion nenhuma.
  await prisma.completion.updateMany({
    where: { userId, taskId, date },
    data: { skipped: false, removed: false },
  });

  return { success: true };
}

export async function getStepsForTaskIds(taskIds: string[]) {
  if (taskIds.length === 0) return [];
  return prisma.taskStep.findMany({
    where: { taskId: { in: taskIds } },
    orderBy: { order: 'asc' },
  });
}

export async function getExtraOccurrencesForUser(userId: string, from: string, to: string) {
  // B8: as datas são strings ISO `YYYY-MM-DD`, então `gte`/`lte` comparam
  // lexicograficamente na ordem certa — é a mesma comparação que o SQL fazia.
  return prisma.extraOccurrence.findMany({
    where: { userId, date: { gte: from, lte: to } },
    select: { id: true, userId: true, taskId: true, date: true },
  });
}
