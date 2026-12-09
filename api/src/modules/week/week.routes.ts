import { FastifyPluginAsync } from 'fastify';
import { getWeekOccurrences } from './week.service.js';
import { getExtraOccurrencesForUser, listTasks } from '../tasks/tasks.service.js';
import { diffDays, mondayOfISO, todayISO, weekEndISO } from '../../../../shared/src/dates.js';

// Segunda da semana atual, usada só quando o cliente omite `start` — cair em "hoje"
// deslocaria a janela de 7 dias sempre que hoje não fosse segunda.
function currentWeekStartISO(): string {
  return mondayOfISO(todayISO());
}

export const weekRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });

    // B1: `from`/`to` servem qualquer faixa de dias num request só. O MonthView
    // disparava 5 a 6 chamadas de `/week` por mês navegado e o mês inteiro brilhava
    // até a última responder. `start` continua existindo e vale uma semana.
    const q = request.query as { start?: string; from?: string; to?: string };
    const start = q.from ?? q.start ?? currentWeekStartISO();
    const end = q.to ?? weekEndISO(start);
    if (end < start) {
      return reply.code(400).send({ statusCode: 400, message: '`to` é anterior a `from`' });
    }
    if (diffDays(start, end) > 400) {
      return reply.code(400).send({ statusCode: 400, message: 'Faixa maior que 400 dias' });
    }

    const [tasks, extraOccurrences] = await Promise.all([
      listTasks(userId, undefined, true),
      getExtraOccurrencesForUser(userId, start, end),
    ]);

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
        extraDays: extraByTaskId.get(task.id) ?? [],
      })),
      start,
      undefined,
      end,
    );
  });
};
