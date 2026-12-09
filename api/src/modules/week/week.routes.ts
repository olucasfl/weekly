import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { getWeekOccurrences } from './week.service.js';
import { getExtraOccurrencesForUser, listTasks } from '../tasks/tasks.service.js';
import { isoDate, requireUser } from '../../lib/routes.js';
import { diffDays, mondayOfISO, todayISO, weekEndISO } from '../../../../shared/src/dates.js';

// Segunda da semana atual, usada só quando o cliente omite `start` — cair em "hoje"
// deslocaria a janela de 7 dias sempre que hoje não fosse segunda.
function currentWeekStartISO(): string {
  return mondayOfISO(todayISO());
}

export const weekRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', {
    schema: {
      querystring: z.object({
        /** Uma semana a partir daqui. O nome antigo, mantido. */
        start: isoDate.optional(),
        /** B1: faixa livre. `from`/`to` servem qualquer número de dias num request só. */
        from: isoDate.optional(),
        to: isoDate.optional(),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    // B1: o MonthView disparava 5 a 6 chamadas de `/week` por mês navegado, e o mês
    // inteiro brilhava até a última responder.
    const q = request.query;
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
  });
};
