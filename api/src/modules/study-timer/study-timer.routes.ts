import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { isStudyTimerAllowed } from '../../lib/studyTimerAccess.js';
import {
  getCurrentSession,
  createSession,
  updateSession,
  pauseSession,
  resumeSession,
  cancelCurrentSession,
  getHistory,
} from './study-timer.service.js';

const sessionBody = z.object({
  startAt: z.string().datetime(),
  totalCycles: z.number().int().min(1).max(48),
  cycleMinutes: z.number().int().min(5).max(120).default(30),
});

export const studyTimerRoutes: FastifyPluginAsyncZod = async (app) => {
  /**
   * Quem não tem o recurso liberado recebe **404**, não 403.
   *
   * 403 contaria que existe um cronômetro aqui e que ele simplesmente não é para
   * você. 404 é a resposta de quem não tem nada a dizer.
   *
   * Vive num hook porque vale para as sete rotas; daí os handlers usarem
   * `request.user!` sem checar: nenhum chega aqui sem passar por cima.
   */
  app.addHook('preHandler', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    if (!isStudyTimerAllowed(userId)) {
      return reply.code(404).send({ statusCode: 404, message: 'Não encontrado' });
    }
  });

  app.get('/session', async (request) => getCurrentSession(request.user!.sub));

  app.post('/session', { schema: { body: sessionBody } }, async (request, reply) => {
    const userId = request.user!.sub;
    await createSession(userId, request.body);
    return reply.code(201).send(await getCurrentSession(userId));
  });

  app.patch('/session', { schema: { body: sessionBody } }, async (request) => {
    const userId = request.user!.sub;
    await updateSession(userId, request.body);
    return getCurrentSession(userId);
  });

  app.delete('/session', async (request) => cancelCurrentSession(request.user!.sub));

  app.post('/session/pause', async (request) => {
    const userId = request.user!.sub;
    await pauseSession(userId);
    return getCurrentSession(userId);
  });

  app.post('/session/resume', async (request) => {
    const userId = request.user!.sub;
    await resumeSession(userId);
    return getCurrentSession(userId);
  });

  app.get('/history', {
    // `coerce` porque a página vem como string na URL; o `.catch(1)` evita que
    // `?page=abc` vire 400 numa listagem — ela só volta para a primeira página.
    schema: { querystring: z.object({ page: z.coerce.number().int().min(1).catch(1).default(1) }) },
  }, async (request) => getHistory(request.user!.sub, request.query.page));
};
