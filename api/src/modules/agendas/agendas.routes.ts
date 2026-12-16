import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { idParam, requireUser } from '../../lib/routes.js';
import {
  acceptInvite, createAgenda, deleteAgenda, disableInvite, getAgenda, getInvite, leaveAgenda,
  listAgendas, listMembers, trazerItens, previewInvite, removeMember, rotateInvite, setMemberRole, setMyNotify, updateAgenda,
} from './agendas.service.js';
import { exportarAtividadeCsv, listarAtividade } from './agendaLog.service.js';
import { ROLES } from './access.js';
import { restoreItem } from '../tasks/tasks.service.js';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const agendaBody = z.object({
  name: z.string().trim().min(1, 'A agenda precisa de um nome').max(60, 'Nome longo demais'),
  color: z.string().regex(HEX, 'Cor deve ser um hex como #5B46E5'),
  description: z.string().max(300, 'Descrição longa demais (máx. 300 caracteres)').optional(),
});

const memberParams = z.object({ id: z.string().min(1), userId: z.string().min(1) });
const roleEnum = z.enum(ROLES as [string, ...string[]]);

export const agendasRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return listAgendas(userId);
  });

  app.post('/', { schema: { body: agendaBody } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return reply.code(201).send(await createAgenda(userId, request.body));
  });

  app.get('/:id', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return getAgenda(userId, request.params.id);
  });

  app.patch('/:id', { schema: { params: idParam, body: agendaBody.partial() } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return updateAgenda(userId, request.params.id, request.body);
  });

  app.delete('/:id', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return deleteAgenda(userId, request.params.id);
  });

  /* pessoas */

  app.get('/:id/members', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return listMembers(userId, request.params.id);
  });

  app.patch('/:id/members/:userId', {
    schema: { params: memberParams, body: z.object({ role: roleEnum }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return setMemberRole(userId, request.params.id, request.params.userId, request.body.role as any);
  });

  app.delete('/:id/members/:userId', { schema: { params: memberParams } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return removeMember(userId, request.params.id, request.params.userId);
  });

  app.patch('/:id/me', {
    schema: { params: idParam, body: z.object({ notify: z.boolean() }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return setMyNotify(userId, request.params.id, request.body.notify);
  });

  app.post('/:id/leave', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return leaveAgenda(userId, request.params.id);
  });

  /* convite (admin) */

  app.get('/:id/invite', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return getInvite(userId, request.params.id);
  });

  app.post('/:id/invite', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return rotateInvite(userId, request.params.id);
  });

  app.delete('/:id/invite', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return disableInvite(userId, request.params.id);
  });

  /* atividade (admin) */

  app.get('/:id/atividade', {
    schema: {
      params: idParam,
      querystring: z.object({
        pessoa: z.string().optional(),
        tipo: z.string().max(20).optional(),
        de: z.coerce.date().optional(),
        ate: z.coerce.date().optional(),
        antes: z.coerce.date().optional(),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const q = request.query;
    return listarAtividade(userId, request.params.id, { actorId: q.pessoa, action: q.tipo, de: q.de, ate: q.ate, before: q.antes });
  });

  /** Traz itens da Pessoal (`de: "personal"`, padrão) ou de outra agenda minha para esta (`taskIds` ou `todos: true`). */
  app.post('/:id/trazer', {
    schema: {
      params: idParam,
      body: z.object({ de: z.string().min(1).default('personal'), taskIds: z.array(z.string().min(1)).max(500).optional(), todos: z.boolean().optional() })
        .refine((b) => b.todos === true || (b.taskIds?.length ?? 0) > 0, 'Escolha os itens ou "todos".'),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const { de, taskIds, todos } = request.body;
    return trazerItens(userId, request.params.id, de, todos ? null : taskIds!);
  });

  /** A Atividade em CSV, para guardar fora do app (admin). */
  app.get('/:id/atividade.csv', { schema: { params: idParam } }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    const csv = await exportarAtividadeCsv(userId, request.params.id);
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="atividade.csv"')
      .send(csv);
  });

  /** Restaurar um item apagado (admin). O botão da Atividade chama isto. */
  app.post('/:id/itens/:taskId/restaurar', {
    schema: { params: z.object({ id: z.string().min(1), taskId: z.string().min(1) }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return restoreItem(userId, request.params.id, request.params.taskId);
  });
};

/**
 * Convites: a prévia é PÚBLICA (quem ainda não tem conta precisa ver para onde vai) e
 * aceitar exige login. Os dois com limite por IP: o código tem 192 bits, mas a rota
 * pública não deve ser um chaveiro grátis para quem tenta adivinhar.
 */
export const convitesRoutes: FastifyPluginAsyncZod = async (app) => {
  const codigo = z.object({ codigo: z.string().min(20).max(64).regex(/^[A-Za-z0-9_-]+$/) });

  app.get('/:codigo', {
    schema: { params: codigo },
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (request) => previewInvite(request.params.codigo));

  app.post('/:codigo/aceitar', {
    schema: { params: codigo },
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    return acceptInvite(userId, request.params.codigo);
  });
};
