import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { loadWeek } from './week.service.js';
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
        /** Seletor do topo: `personal` ou o id de uma agenda. Sem ele, Todas. */
        agenda: z.string().min(1).optional(),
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

    return loadWeek(userId, start, end, { agenda: q.agenda });
  });
};
