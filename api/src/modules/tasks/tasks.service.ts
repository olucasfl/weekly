import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { assertOwnCategory } from '../categories/categories.service.js';
import { addDaysISO, todayISO } from '../../../../shared/src/dates.js';
import {
  capabilitiesFor, personalTaskWhere, requireCanCreateIn, requireItemEdit, requireRole, taskScopeWhere, visibleTaskWhere,
} from '../agendas/access.js';
import { actorOf, diffCampos, logItem, type Via } from '../agendas/itemLog.js';

/** Onde o item mora. `inPersonal` é a Pessoal de quem criou; `agendaIds` são as compartilhadas. */
export type Lugares = { agendaIds?: string[]; inPersonal?: boolean };

/** Campos de item que o log conta (os pessoais — categoria, lembrete — ficam de fora). */
const CAMPOS_LOGADOS = [
  'title', 'type', 'weekdays', 'date', 'endDate', 'startTime', 'endTime', 'notes', 'important',
  'recurrenceType', 'biweeklyAnchor', 'monthlyDay', 'monthlyWeekday', 'monthlyWeek', 'yearlyMonth', 'active', 'pausedUntil',
] as const;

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
  { includeExternal = true, agenda, visibility = 'personal' }: {
    includeExternal?: boolean;
    /** Recorte do seletor do topo: `personal` ou o id de uma agenda. */
    agenda?: string;
    /** `personal` (padrão: só o que é da Pessoal, como sempre foi) ou `visible` (também as compartilhadas). */
    visibility?: 'personal' | 'visible';
  } = {},
) {
  const scope = agenda
    ? await taskScopeWhere(userId, agenda)
    : visibility === 'visible' ? visibleTaskWhere(userId) : personalTaskWhere(userId);
  const rows = await prisma.task.findMany({
    where: {
      ...scope,
      ...(type ? { type } : {}),
      ...(!includeDeleted ? { deletedAt: null } : {}),
      ...(!includeExternal ? { externalSource: MANUAL } : {}),
    },
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    include: {
      category: { select: { id: true, name: true, color: true } },
      steps: { orderBy: { order: 'asc' }, select: { id: true, title: true } },
      user: { select: { id: true, name: true } },
      agendas: { select: { agenda: { select: { id: true, name: true, color: true } } } },
    },
  });
  const caps = await capabilitiesFor(userId);
  return rows.map(({ user, agendas, ...t }) => {
    const mine = t.userId === userId;
    return {
      ...caps({ userId: t.userId, inPersonal: t.inPersonal, agendaIds: agendas.map((a) => a.agenda.id) }),
      ...t,
      // Categoria é da pessoa: quem vê o item de outra pessoa não vê a dela.
      ...(mine ? {} : { categoryId: null, category: null }),
      createdBy: { id: user.id, name: user.name, isMe: mine },
      agendas: agendas.map((a) => a.agenda),
    };
  });
}

export async function createTask(
  userId: string,
  input: Omit<TaskRecord, 'id' | 'userId'> & { steps?: TaskStepInput[] } & Lugares,
  ctx: { via?: Via } = {},
) {
  await assertOwnCategory(userId, input.categoryId);
  const agendaIds = [...new Set(input.agendaIds ?? [])];
  const inPersonal = input.inPersonal ?? true;
  if (!inPersonal && agendaIds.length === 0) {
    throw Object.assign(new Error('Escolha pelo menos uma agenda para o item.'), { statusCode: 400 });
  }
  // Todas as agendas são conferidas ANTES de gravar qualquer coisa.
  await requireCanCreateIn(userId, agendaIds);

  const created = await prisma.task.create({
    data: {
      userId,
      inPersonal,
      ...(agendaIds.length > 0 ? { agendas: { create: agendaIds.map((agendaId) => ({ agendaId })) } } : {}),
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
  await logItem({ userId, agendaIds, action: 'item.criado', taskId: created.id, via: ctx.via, summary: `criou "${created.title}"` });
  return created;
}

export async function updateTask(
  userId: string,
  id: string,
  rawInput: Partial<TaskRecord> & { steps?: TaskStepInput[] } & Lugares,
  ctx: { via?: Via } = {},
) {
  // Quem pode editar: o criador (item na sua Pessoal) ou quem tem papel na agenda do item.
  const acc = await requireItemEdit(userId, id);
  const existing = await prisma.task.findUniqueOrThrow({ where: { id } });
  const ownerId = existing.userId;
  const souDono = ownerId === userId;

  // Categoria e lembrete são da pessoa que criou: os outros membros nem os veem, então
  // uma edição vinda deles não pode mexer nisso.
  const input = souDono ? rawInput : { ...rawInput, categoryId: undefined, reminder: undefined, reminderMin: undefined };
  if (souDono) await assertOwnCategory(userId, input.categoryId);

  // Onde o item mora: só muda se o pedido trouxe `agendaIds` e/ou `inPersonal`.
  const antesAgendas = acc.agendaIds;
  let depoisAgendas = antesAgendas;
  let inPersonal = existing.inPersonal;
  if (rawInput.agendaIds !== undefined || rawInput.inPersonal !== undefined) {
    depoisAgendas = rawInput.agendaIds !== undefined ? [...new Set(rawInput.agendaIds)] : antesAgendas;
    if (rawInput.inPersonal !== undefined && rawInput.inPersonal !== inPersonal) {
      if (!souDono) throw Object.assign(new Error('Só quem criou decide se o item fica na Pessoal.'), { statusCode: 403 });
      inPersonal = rawInput.inPersonal;
    }
    if (!inPersonal && depoisAgendas.length === 0) {
      throw Object.assign(new Error('Escolha pelo menos uma agenda para o item.'), { statusCode: 400 });
    }
    // Para entrar numa agenda nova, tem de poder criar nela.
    await requireCanCreateIn(userId, depoisAgendas.filter((a) => !antesAgendas.includes(a)));
  }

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
            .map(({ s, i }) => ({ userId: ownerId, title: s.title, order: i })),
        },
      }
    : {};

  const atualizado = await prisma.task.update({
    where: { id },
    data: {
      inPersonal,
      ...(depoisAgendas !== antesAgendas
        ? { agendas: {
            deleteMany: { agendaId: { notIn: depoisAgendas } },
            create: depoisAgendas.filter((a) => !antesAgendas.includes(a)).map((agendaId) => ({ agendaId })),
          } }
        : {}),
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

  const mudou = diffCampos(existing as unknown as Record<string, unknown>, input as Record<string, unknown>, CAMPOS_LOGADOS);
  const todas = [...new Set([...antesAgendas, ...depoisAgendas])];
  if (Object.keys(mudou).length > 0) {
    await logItem({ userId, agendaIds: depoisAgendas, action: 'item.editado', taskId: id, via: ctx.via, summary: `editou "${atualizado.title}"`, changes: mudou });
  }
  if (depoisAgendas !== antesAgendas) {
    const nomes = await prisma.agenda.findMany({ where: { id: { in: todas } }, select: { id: true, name: true } });
    const nome = (x: string) => nomes.find((n) => n.id === x)?.name ?? x;
    const entrou = depoisAgendas.filter((a) => !antesAgendas.includes(a));
    const saiu = antesAgendas.filter((a) => !depoisAgendas.includes(a));
    if (entrou.length + saiu.length > 0) {
      await logItem({
        userId, agendaIds: todas, action: 'item.agendas', taskId: id, via: ctx.via,
        summary: `mudou as agendas de "${atualizado.title}"`,
        changes: { agendas: { de: antesAgendas.map(nome), para: depoisAgendas.map(nome) } },
      });
    }
  }
  return atualizado;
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
  ctx: { via?: Via } = {},
) {
  const acc = await requireItemEdit(userId, id);
  const ownerId = acc.ownerId;
  const compartilhado = acc.agendaIds.length > 0;
  const logar = (summary: string) =>
    logItem({ userId, agendaIds: acc.agendaIds, action: 'item.apagado', taskId: id, via: ctx.via, summary });

  if (scope === 'all') {
    // Em agenda compartilhada apagar é SEMPRE soft: some para todos e o admin restaura
    // pela Atividade. Só a Pessoal (sem ninguém mais olhando) apaga de verdade.
    if (compartilhado) {
      await prisma.task.update({ where: { id }, data: { archivedAt: new Date() } });
      await logar(`apagou "${acc.title}"`);
    } else {
      await prisma.task.delete({ where: { id } });
    }
    return { success: true, scope };
  }

  if (scope === 'one') {
    if (!date) throw Object.assign(new Error('Data obrigatória para apagar só um dia'), { statusCode: 400 });
    await prisma.completion.upsert({
      where: { userId_taskId_date: { userId: ownerId, taskId: id, date } },
      // `removed` faz o dia SUMIR da Semana; `skipped` junto mantém progresso,
      // streak e push tratando-o como pulado, sem mexer em nenhum deles.
      create: { userId: ownerId, taskId: id, date, done: false, skipped: true, removed: true },
      update: { skipped: true, done: false, removed: true },
    });
    await logar(`apagou o dia ${date} de "${acc.title}"`);
    return { success: true, scope };
  }

  const from = date ?? todayISO();
  await prisma.task.update({ where: { id }, data: { deletedAt: addDaysISO(from, -1) } });
  await logar(`apagou "${acc.title}" a partir de ${from}`);
  return { success: true, scope };
}

/**
 * Restaura um item apagado de uma agenda. **Só o admin dela**; o item tem de estar
 * mesmo nessa agenda (senão um admin restauraria o que não é da agenda dele).
 */
export async function restoreItem(userId: string, agendaId: string, taskId: string, ctx: { via?: Via } = {}) {
  await requireRole(userId, agendaId, 'manage');
  const task = await prisma.task.findFirst({
    where: { id: taskId, agendas: { some: { agendaId } } },
    select: { id: true, title: true, archivedAt: true },
  });
  if (!task) throw notFound('Tarefa não encontrada');
  if (!task.archivedAt) throw Object.assign(new Error('Este item já está ativo.'), { statusCode: 409 });
  await prisma.task.update({ where: { id: taskId }, data: { archivedAt: null } });
  const ags = await prisma.taskAgenda.findMany({ where: { taskId }, select: { agendaId: true } });
  await logItem({ userId, agendaIds: ags.map((a) => a.agendaId), action: 'item.restaurado', taskId, via: ctx.via, summary: `restaurou "${task.title}"` });
  return { success: true };
}

// Limpa de uma vez a lista de "Passados" da aba Eventos. É o mesmo soft-delete do
// deleteTask (deletedAt = hoje), então as ocorrências já passadas continuam no dia
// delas na Semana — só o evento sai da listagem.
export async function deletePastEvents(userId: string) {
  const today = todayISO();
  const events = await prisma.task.findMany({
    where: { userId, type: 'SCHEDULED', deletedAt: null, inPersonal: true, archivedAt: null, agendas: { none: {} } },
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

export async function addExtraOccurrence(actorId: string, taskId: string, date: string) {
  const acc = await requireItemEdit(actorId, taskId);
  const userId = acc.ownerId;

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

/** Os dias extras de um conjunto de itens (inclui os que são de outras pessoas e estão nas minhas agendas). */
export async function getExtraOccurrencesForTasks(taskIds: string[], from: string, to: string) {
  if (taskIds.length === 0) return [];
  return prisma.extraOccurrence.findMany({
    where: { taskId: { in: taskIds }, date: { gte: from, lte: to } },
    select: { id: true, userId: true, taskId: true, date: true },
  });
}
