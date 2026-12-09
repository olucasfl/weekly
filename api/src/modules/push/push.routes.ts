import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../env.js';
import { requireUser } from '../../lib/routes.js';

/**
 * O endpoint que o navegador gera é uma URL do serviço de push (FCM, Mozilla,
 * Windows). Exigir `url()` barra lixo antes de ele virar linha no banco e, depois,
 * uma tentativa de envio que falha para sempre.
 */
const endpointUrl = z.string().url('Endpoint inválido').max(2000);

/** IANA, como `America/Sao_Paulo`. O job agrupa os envios por este valor. */
const timezone = z.string().min(1).max(64).default('UTC');

export const pushRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get('/public-key', async () => ({ publicKey: env.VAPID_PUBLIC_KEY }));

  app.post('/subscribe', {
    schema: {
      body: z.object({
        endpoint: endpointUrl,
        p256dh: z.string().min(1),
        auth: z.string().min(1),
        timezone,
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    const { endpoint, p256dh, auth, timezone: tz } = request.body;

    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh, auth, timezone: tz },
      update: { userId, p256dh, auth, timezone: tz },
    });

    // Um aparelho só tem uma subscription viva por vez. Quando o navegador troca o
    // endpoint (limpar dados do site, reinstalar o PWA), as linhas antigas deste
    // usuário estão mortas e ninguém avisou — sem isto, a mesma notificação sai
    // várias vezes para o mesmo aparelho.
    await prisma.pushSubscription.deleteMany({
      where: { userId, endpoint: { not: endpoint } },
    });

    return reply.code(201).send({ ok: true });
  });

  app.delete('/subscribe', {
    schema: { body: z.object({ endpoint: endpointUrl }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    await prisma.pushSubscription.deleteMany({ where: { userId, endpoint: request.body.endpoint } });
    return { ok: true };
  });

  // Chamado na abertura do app, para o fuso guardado seguir o do aparelho.
  app.patch('/timezone', {
    schema: { body: z.object({ timezone }) },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    await prisma.pushSubscription.updateMany({
      where: { userId },
      data: { timezone: request.body.timezone },
    });
    return { ok: true };
  });
};
