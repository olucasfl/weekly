import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  createGoal, deleteGoal, getGoalsSummary,
  listGoals, updateGoal, updateGoalProgress,
} from './goals.service.js';
import { idParam, isoDate, requireUser } from '../../lib/routes.js';

export const goalBody = z.object({
  title: z.string().min(1, 'A meta precisa de um título').max(80, 'Título longo demais'),
  target: z.number().int().min(1).max(99).default(1),
  /** `null` = meta recorrente, de toda semana. */
  weekStart: isoDate.nullable().optional(),
  categoryId: z.string().nullable().optional(),
  /** Meta de uma agenda compartilhada (sem ele, é da Pessoal). Não muda depois de criada. */
  agendaId: z.string().min(1).nullable().optional(),
});

/** `weekStart` deixou de ser opcional-que-vira-400: agora é exigido no schema. */
const weekQuery = z.object({ weekStart: isoDate, /** Seletor do topo: all (padrão), personal ou o id da agenda. */ agenda: z.string().min(1).optional() });

export const goalsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', { schema: { querystring: weekQuery } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return listGoals(userId, request.query.weekStart, { agenda: request.query.agenda ?? 'all' });
  });

  app.get('/summary', { schema: { querystring: weekQuery } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return getGoalsSummary(userId, request.query.weekStart);
  });

  app.post('/', { schema: { body: goalBody } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return reply.code(201).send(await createGoal(userId, request.body));
  });

  app.patch('/:id', {
    schema: { params: idParam, body: goalBody.partial().omit({ agendaId: true }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return updateGoal(userId, request.params.id, request.body);
  });

  app.delete('/:id', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return deleteGoal(userId, request.params.id);
  });

  app.put('/:id/progress', {
    schema: {
      params: idParam,
      body: z.object({ weekStart: isoDate, count: z.number().int().min(0).max(999) }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { weekStart, count } = request.body;
    return updateGoalProgress(userId, request.params.id, weekStart, count);
  });
};
