import { buildWeekOccurrences, type TaskLike, type OccurrenceItem } from '../../../../shared/src/recurrence.js';
import { getCompletionsForTasks, getStepCompletionsForTasks } from '../completions/completions.service.js';
import { getExtraOccurrencesForTasks, getStepsForTaskIds, listTasks } from '../tasks/tasks.service.js';
import { roleCan, type Role } from '../agendas/access.js';
import { prisma } from '../../lib/prisma.js';
import { addDaysISO, todayISO } from '../../../../shared/src/dates.js';

// `today` entra sempre explícito (T2). O default é a data LOCAL do processo, nunca
// `toISOString()`: UTC no Brasil vira amanhã depois das 21h, e aí o filtro de soft-delete
// lá embaixo soltava a ocorrência de hoje três horas antes da virada.
export async function getWeekOccurrences(
  userId: string,
  tasks: TaskLike[],
  weekStart: string,
  today: string = todayISO(),
  /**
   * Último dia da faixa, inclusive (B1). Sem ele, a faixa é a semana de 7 dias de
   * sempre. Com ele, o motor é chamado em blocos de 7 dias até cobrir tudo — o
   * `MonthView` passa a fazer 1 request em vez de 5 ou 6, e o mês deixa de brilhar
   * inteiro até a última semana responder.
   */
  rangeEnd?: string,
) {
  const weekEnd = rangeEnd && rangeEnd > addDaysISO(weekStart, 6)
    ? rangeEnd
    : addDaysISO(weekStart, 6);
  // O estado de "feito" fica na linha do DONO do item (em agenda compartilhada, quem
  // criou) — então a leitura é pelos itens, não só pelo `userId` de quem olha.
  const ownerIds = [...new Set(tasks.map((t) => (t as { userId?: string }).userId ?? userId))];
  const taskIds = tasks.map((t) => t.id);
  const [completions, stepDefs, stepCompletions] = await Promise.all([
    getCompletionsForTasks(ownerIds, taskIds, weekStart, weekEnd),
    getStepsForTaskIds(taskIds),
    getStepCompletionsForTasks(ownerIds, taskIds, weekStart, weekEnd),
  ]);
  const completionMap = new Map(completions.map((c) => [`${c.taskId}:${c.date}`, c]));
  const doneByIds = [...new Set(completions.filter((c) => c.done && c.doneById).map((c) => c.doneById!))];
  const doneByUsers = doneByIds.length > 0
    ? await prisma.user.findMany({ where: { id: { in: doneByIds } }, select: { id: true, name: true } })
    : [];
  const doneByName = new Map(doneByUsers.map((u) => [u.id, u.name]));

  const stepsByTask = new Map<string, { id: string; title: string }[]>();
  for (const s of stepDefs) {
    const list = stepsByTask.get(s.taskId) ?? [];
    list.push({ id: s.id, title: s.title });
    stepsByTask.set(s.taskId, list);
  }
  const stepDoneMap = new Map(stepCompletions.map((sc) => [`${sc.taskStepId}:${sc.date}`, sc.done]));

  // O motor expande exatamente 7 dias por chamada e essa assinatura não muda (é a
  // restrição absoluta do plano). Para uma faixa maior, chamamos em blocos e cortamos
  // o que sobrar das pontas — a dedupe por `taskId:date` cobre a borda entre blocos.
  const seen = new Set<string>();
  const regular: OccurrenceItem[] = [];
  for (let block = weekStart; block <= weekEnd; block = addDaysISO(block, 7)) {
    for (const occ of buildWeekOccurrences(tasks, block, today)) {
      if (occ.date < weekStart || occ.date > weekEnd) continue;
      const key = `${occ.task.id}:${occ.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      regular.push(occ);
    }
  }

  // Extra occurrences handled here so tsx watch picks it up (shared/ may not be watched)
  const extraItems: OccurrenceItem[] = [];
  for (const task of tasks) {
    if (task.active === false) continue;
    for (const extraDay of task.extraDays ?? []) {
      if (extraDay < weekStart || extraDay > weekEnd) continue;
      if (task.deletedAt && extraDay > task.deletedAt) continue;
      if (task.pausedUntil && extraDay >= today && extraDay <= task.pausedUntil) continue;
      if (!regular.some((o) => o.task.id === task.id && o.date === extraDay)) {
        extraItems.push({ task, date: extraDay });
      }
    }
  }

  const all = [...regular, ...extraItems].sort((a, b) => a.date.localeCompare(b.date));

  return all
    // "Apagar só este dia": some de vez, diferente de pulado (abaixo). Vem antes de
    // tudo porque nada mais deve ver essa ocorrência.
    .filter((item) => !completionMap.get(`${item.task.id}:${item.date}`)?.removed)
    // F8: ocorrência pulada NÃO sai mais da lista.
    //
    // Antes ela sumia — e sumir é indistinguível de nunca ter existido. A pessoa
    // olhava a quinta-feira vazia sem saber se tinha pulado a academia ou se a
    // rotina simplesmente não caía ali. Agora ela fica, com `skipped: true`, e o
    // cartão mostra o chip "pulei". Quem não quer ver desmarca.
    .filter((item) => {
      if (!item.task.deletedAt) return true;
      // Apagar corta de hoje em diante; o que já passou é histórico e continua no dia,
      // tenha sido marcado como feito ou não (antes só sobrevivia se estivesse feito,
      // então apagar um evento passado o sumia do dia dele também).
      if (item.date < today) return true;
      return completionMap.get(`${item.task.id}:${item.date}`)?.done === true;
    })
    .map((item) => {
      const c = completionMap.get(`${item.task.id}:${item.date}`);
      const taskSteps = stepsByTask.get(item.task.id);
      return {
        taskId: item.task.id,
        title: item.task.title,
        date: item.date,
        startTime: item.task.startTime,
        endTime: item.task.endTime,
        reminder: item.task.reminder,
        done: c?.done ?? false,
        // F8: "pulei" é diferente de "não fiz". Pulado não conta contra o
        // progresso; não feito conta.
        skipped: c?.skipped ?? false,
        type: item.task.type,
        categoryId: item.task.categoryId,
        category: item.task.category ?? null,
        isMultiDay: item.isMultiDay ?? false,
        multiDayPos: item.multiDayPos ?? null,
        endDate: item.task.endDate ?? null,
        notes: item.task.notes ?? null,
        // I6: o front esconde lápis e lixeira quando isto é true. Vem do banco, não
        // da origem: um dia pode haver outra fonte somente-leitura além de feriado.
        //
        // O cast existe porque `TaskLike` vive em `shared/src/recurrence.ts`, que esta
        // refatoração não toca — nem para acrescentar um campo opcional. O motor não
        // lê nenhum dos dois; eles só atravessam daqui para a resposta.
        readOnly: (item.task as { readOnly?: boolean }).readOnly ?? false,
        // Agendas compartilhadas: tudo isto atravessa por cast, como `readOnly`.
        ...(() => {
          const t = item.task as unknown as { createdBy?: unknown; agendas?: unknown; inPersonal?: boolean; canEdit?: boolean; canMark?: boolean };
          return {
            createdBy: t.createdBy ?? null,
            agendas: t.agendas ?? [],
            inPersonal: t.inPersonal ?? true,
            canEdit: t.canEdit ?? true,
            canMark: t.canMark ?? true,
            doneBy: c?.done && c.doneById ? { id: c.doneById, name: doneByName.get(c.doneById) ?? null } : null,
          };
        })(),
        externalSource: (item.task as { externalSource?: string }).externalSource ?? 'manual',
        steps: taskSteps && taskSteps.length > 0
          ? taskSteps.map((s) => ({ id: s.id, title: s.title, done: stepDoneMap.get(`${s.id}:${item.date}`) ?? false }))
          : undefined,
      };
    });
}

/**
 * Carrega a semana (ou a faixa) de um usuário, pronta para devolver.
 *
 * Isto morava dentro de `week.routes.ts`. Saiu de lá quando o MCP remoto
 * precisou da mesma coisa: ler as tasks, juntar os dias extras e chamar o
 * motor. Duplicar significaria que um `readOnly` esquecido de um lado
 * apareceria num canal e não no outro — que é exatamente o bug que o I6 já
 * custou uma vez.
 */
export async function loadWeek(userId: string, start: string, end: string, opts: { agenda?: string } = {}) {
  // `visible`: a Semana mostra a Pessoal e tudo que está nas agendas da pessoa; o
  // seletor do topo (`agenda`) estreita para uma só.
  const tasks = await listTasks(userId, undefined, true, { visibility: 'visible', agenda: opts.agenda });
  const extraOccurrences = await getExtraOccurrencesForTasks(tasks.map((t) => t.id), start, end);

  // O que a pessoa pode fazer em cada item (o front esconde lápis e caixa de marcar).
  const meus = await prisma.agendaMember.findMany({ where: { userId }, select: { agendaId: true, role: true } });
  const papel = new Map(meus.map((m) => [m.agendaId, m.role as Role]));
  const pode = (t: (typeof tasks)[number], action: 'mark' | 'editOwn' | 'editAny') => {
    if (t.userId === userId && t.inPersonal) return true;
    return t.agendas.some((a) => roleCan(papel.get(a.id), action === 'editOwn' && t.userId !== userId ? 'editAny' : action));
  };

  const extraByTaskId = new Map<string, string[]>();
  for (const eo of extraOccurrences) {
    const list = extraByTaskId.get(eo.taskId) ?? [];
    list.push(eo.date);
    extraByTaskId.set(eo.taskId, list);
  }

  return getWeekOccurrences(
    userId,
    tasks.map((task) => ({
      id: task.id,
      userId: task.userId,
      createdBy: task.createdBy,
      agendas: task.agendas,
      inPersonal: task.inPersonal,
      canMark: !task.readOnly && pode(task, 'mark'),
      canEdit: !task.readOnly && pode(task, 'editOwn'),
      title: task.title,
      type: task.type as 'RECURRING' | 'SCHEDULED',
      weekdays: task.weekdays,
      date: task.date ?? undefined,
      endDate: task.endDate ?? undefined,
      startTime: task.startTime,
      endTime: task.endTime ?? undefined,
      reminder: task.reminder,
      reminderMin: task.reminderMin,
      active: task.active,
      categoryId: task.categoryId ?? undefined,
      category: task.category ?? undefined,
      recurrenceType: task.recurrenceType,
      biweeklyAnchor: task.biweeklyAnchor ?? undefined,
      monthlyDay: task.monthlyDay ?? undefined,
      monthlyWeekday: task.monthlyWeekday ?? undefined,
      monthlyWeek: task.monthlyWeek ?? undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      yearlyMonth: (task as any).yearlyMonth ?? undefined,
      deletedAt: task.deletedAt ?? undefined,
      pausedUntil: task.pausedUntil ?? undefined,
      notes: task.notes ?? undefined,
      // I6: sem estes dois, o cartão de feriado chegava ao front como item
      // comum — com lápis, lixeira e caixa de marcar. Este mapeamento reconstrói
      // a task campo a campo, então tudo que não está escrito aqui some.
      readOnly: task.readOnly ?? false,
      externalSource: task.externalSource ?? 'manual',
      extraDays: extraByTaskId.get(task.id) ?? [],
    })),
    start,
    undefined,
    end,
  );
}
