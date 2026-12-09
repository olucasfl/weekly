import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { getNote, upsertNote } from './notes.service.js';
import { isoDate, requireUser } from '../../lib/routes.js';
import { todayISO } from '../../../../shared/src/dates.js';

export const notesRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', {
    schema: { querystring: z.object({ date: isoDate.optional() }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return getNote(userId, request.query.date ?? todayISO());
  });

  app.put('/', {
    schema: {
      body: z.object({
        date: isoDate,
        // Sem limite, uma nota colada de um documento inteiro ia para o banco e
        // voltava em toda carga da semana.
        content: z.string().max(10_000, 'A anotação ficou grande demais'),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { date, content } = request.body;
    return upsertNote(userId, date, content);
  });
};
