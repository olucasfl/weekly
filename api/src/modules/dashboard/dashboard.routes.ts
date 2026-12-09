import { FastifyPluginAsync } from 'fastify';
import { getDashboard } from './dashboard.service.js';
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
};
