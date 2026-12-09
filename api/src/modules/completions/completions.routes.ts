import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { markCompletion, skipOccurrence } from './completions.service.js';
import { isoDate, requireUser } from '../../lib/routes.js';

const base = z.object({ taskId: z.string().min(1), date: isoDate });

export const completionsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.put('/', {
    schema: { body: base.extend({ done: z.boolean() }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { taskId, date, done } = request.body;
    return markCompletion(userId, taskId, date, done);
  });

  app.patch('/', {
    schema: { body: base.extend({ skipped: z.boolean() }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { taskId, date, skipped } = request.body;
    return skipOccurrence(userId, taskId, date, skipped);
  });
};
