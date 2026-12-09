import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { getDashboard } from './dashboard.service.js';
import { getItemStats } from './itemStats.service.js';
import { isoDate, notFound, requireUser } from '../../lib/routes.js';
import { mondayOfISO, todayISO } from '../../../../shared/src/dates.js';

// Segunda da semana atual, usada só quando o cliente omite `start`.
function currentWeekStartISO(): string {
  return mondayOfISO(todayISO());
}

export const dashboardRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', {
    schema: { querystring: z.object({ start: isoDate.optional() }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return getDashboard(userId, request.query.start ?? currentWeekStartISO());
  });

  /**
   * F7: streak e mapa do ano de UMA rotina.
   *
   * Rota separada do `/dashboard` de propósito: ela expande um ano de ocorrências
   * e só interessa quando a pessoa abre o detalhe de um item. Embutir isso no
   * dashboard faria toda abertura da tela de progresso pagar por um dado que
   * quase nunca é olhado.
   */
  app.get('/item/:taskId', {
    schema: { params: z.object({ taskId: z.string().min(1) }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    const stats = await getItemStats(userId, request.params.taskId);
    if (!stats) throw notFound('Item não encontrado');
    return stats;
  });
};
