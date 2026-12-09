import { FastifyPluginAsync } from 'fastify';
import { getDashboard } from './dashboard.service.js';
import { getItemStats } from './itemStats.service.js';
import { mondayOfISO, todayISO } from '../../../../shared/src/dates.js';

// Segunda da semana atual, usada só quando o cliente omite `start`.
function currentWeekStartISO(): string {
  return mondayOfISO(todayISO());
}

export const dashboardRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });

    const start = (request.query as { start?: string }).start ?? currentWeekStartISO();
    return getDashboard(userId, start);
  });

  /**
   * F7: streak e mapa do ano de UMA rotina.
   *
   * Rota separada do `/dashboard` de propósito: ela expande um ano de ocorrências
   * e só interessa quando a pessoa abre o detalhe de um item. Embutir isso no
   * dashboard faria toda abertura da tela de progresso pagar por um dado que
   * quase nunca é olhado.
   */
  app.get('/item/:taskId', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });

    const stats = await getItemStats(userId, (request.params as { taskId: string }).taskId);
    if (!stats) return reply.code(404).send({ statusCode: 404, message: 'Item não encontrado' });
    return stats;
  });
};
