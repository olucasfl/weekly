import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { createCategory, deleteCategory, listCategories, updateCategory } from './categories.service.js';
import { idParam, requireUser } from '../../lib/routes.js';

export const categoryBody = z.object({
  name: z.string().min(1, 'A categoria precisa de um nome').max(40, 'Nome longo demais'),
  // Hex de 3 ou 6 dígitos. Sem isto dava para gravar qualquer string como cor, e
  // ela chegava ao `style` do cartão como nada.
  color: z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Cor deve ser um hex como #5B46E5'),
});

export const categoriesRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return listCategories(userId);
  });

  app.post('/', { schema: { body: categoryBody } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return reply.code(201).send(await createCategory(userId, request.body));
  });

  app.patch('/:id', {
    schema: { params: idParam, body: categoryBody.partial() },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return updateCategory(userId, request.params.id, request.body);
  });

  app.delete('/:id', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return deleteCategory(userId, request.params.id);
  });
};
