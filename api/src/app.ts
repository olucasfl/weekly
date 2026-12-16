import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, ZodTypeProvider } from 'fastify-type-provider-zod';
import fastifyCors from '@fastify/cors';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';

import { env } from './env.js';
import { verifyAccessToken } from './lib/auth.js';
import { prisma } from './lib/prisma.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { categoriesRoutes } from './modules/categories/categories.routes.js';
import { tasksRoutes } from './modules/tasks/tasks.routes.js';
import { weekRoutes } from './modules/week/week.routes.js';
import { completionsRoutes } from './modules/completions/completions.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { notesRoutes } from './modules/notes/notes.routes.js';
import { goalsRoutes } from './modules/goals/goals.routes.js';
import { studyTimerRoutes } from './modules/study-timer/study-timer.routes.js';
import { integrationsRoutes, publicIntegrationRoutes } from './modules/integrations/integrations.routes.js';
import { agendasRoutes, convitesRoutes } from './modules/agendas/agendas.routes.js';
import { mcpRemoteRoutes } from './modules/integrations/mcpRemote.routes.js';
import { resolveToken } from './modules/integrations/integrations.service.js';
import { asZodError, zodMessage } from './lib/zodError.js';

export async function buildApp() {
  const app = Fastify({ logger: true });
  app.withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(fastifyCookie);
  await app.register(fastifyHelmet, { contentSecurityPolicy: false });
  await app.register(fastifyCors, { origin: env.CORS_ORIGIN.split(',') });
  await app.register(fastifyRateLimit, {
    global: false, // só aplica em rotas que optarem
  });

  app.decorateRequest('user', null);
  const PUBLIC_PATHS = new Set([
    '/auth/login',
    '/auth/register',
    '/auth/verify-email',
    '/auth/resend-verification',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/refresh',
    '/auth/verify-email-change',
    '/health',
  ]);

  /**
   * Rotas abertas por token opaco, não por sessão (Etapa 4).
   *
   * `/calendar/<token>.ics` e `/widget?token=` são chamadas pelo app de calendário
   * do celular e por um script de widget, que não fazem login. A autorização é o
   * token em si, conferido dentro da rota; token ausente ou de integração
   * desligada responde 404.
   */
  // `/mcp` entra aqui não por ser público, mas porque precisa recusar em
  // JSON-RPC: um cliente MCP não entende `{statusCode, message}`, e é o 401
  // dele que dispara o pedido de credencial. A conferência do token acontece
  // dentro da rota, com o mesmo `resolveToken` das outras integrações.
  const TOKEN_PATHS = [/^\/calendar\/[^/]+$/, /^\/widget$/, /^\/mcp$/];

  // A prévia do convite é pública (quem ainda não tem conta precisa ver para onde vai).
  // Só o GET dela: `/convites/:codigo/aceitar` não casa e continua exigindo login.
  const PUBLIC_PREVIEW = /^\/convites\/[A-Za-z0-9_-]+$/;

  // O que um token de serviço do MCP pode tocar (ver o hook abaixo).
  const SERVICE_PATHS = /^\/(week|tasks|completions|categories|goals|notes)(\/|$)/;

  app.addHook('preHandler', async (request, reply) => {
    const path = request.url.split('?')[0];
    if (PUBLIC_PATHS.has(path)) {
      return;
    }
    if (TOKEN_PATHS.some((re) => re.test(path))) {
      return;
    }
    if (request.method === 'GET' && PUBLIC_PREVIEW.test(path)) {
      return;
    }

    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      reply.code(401).send({ statusCode: 401, message: 'Token ausente' });
      return;
    }

    const token = authHeader.replace('Bearer ', '');
    const payload = verifyAccessToken(token);

    if (!payload || typeof payload.sub !== 'string') {
      /*
       * Pode ser um token de serviço do MCP (Etapa 4), que não é JWT: é opaco, de
       * vida longa e vive na tabela `Integration`.
       *
       * A ordem importa — o JWT é tentado primeiro, sem ir ao banco, então o
       * caminho normal de toda request do app continua sem consulta nenhuma. Só
       * quem falha na verificação de assinatura paga a ida ao Postgres.
       */
      const service = await resolveToken('mcp', token);
      if (service) {
        /*
         * Token de serviço é uma credencial para a AGENDA, não para a conta.
         *
         * Sem esta trava ele valia em qualquer rota autenticada: um token de
         * escrita vazado podia apagar a conta (`DELETE /auth/account`), religar e
         * trocar as outras integrações (`/integrations`) e mexer no perfil. Com o
         * MCP aberto a qualquer pessoa, o token passa por mais mãos — o que ele
         * alcança tem de ser só o que as ferramentas usam: semana, itens,
         * marcações e categorias.
         */
        if (!SERVICE_PATHS.test(path)) {
          reply.code(403).send({
            statusCode: 403,
            message: 'Este token só alcança a agenda (semana, itens, marcações, categorias, metas e anotações).',
          });
          return;
        }
        // Apagar de vez e em lote ficam só para o app, com sessão. O que o MCP
        // apaga é sempre recuperável: "deste dia em diante" ou um dia só.
        if (request.method === 'DELETE') {
          // Categoria e meta levam junto o que não volta (a cor, o histórico de
          // contagem). O app apaga; o token não.
          if (/^\/(categories|goals)\//.test(path)) {
            reply.code(403).send({
              statusCode: 403,
              message: 'Este token não apaga categorias nem metas por aqui.',
            });
            return;
          }
          const scope = new URL(request.url, 'http://x').searchParams.get('scope');
          if (scope === 'all' || path === '/tasks/scheduled/past') {
            reply.code(403).send({
              statusCode: 403,
              message: 'Este token não apaga de vez. Use "deste dia em diante" ou só um dia.',
            });
            return;
          }
        }
        const access = (service.options as { access?: string })?.access ?? 'read';
        // Escopo `read` significa read: nada de POST, PATCH, PUT ou DELETE. O
        // usuário escolheu isso na tela, e é aqui que a escolha vira regra.
        if (access === 'read' && request.method !== 'GET') {
          reply.code(403).send({
            statusCode: 403,
            message: 'Este token é só de leitura. Mude o escopo em Perfil → Integrações.',
          });
          return;
        }
        request.user = { sub: service.userId, email: '' };
        return;
      }

      reply.code(401).send({ statusCode: 401, message: 'Token inválido' });
      return;
    }

    // B3: o `email` já vem assinado dentro do próprio token (ver
    // `createAccessToken` em auth.service.ts), então o `findUserById` daqui era uma
    // ida ao Postgres em TODA request autenticada — 50 a 150ms no plano gratuito,
    // antes de a rota começar a fazer o trabalho dela.
    //
    // O que se perde é detectar, no meio da vida de um token, que a conta foi
    // apagada. O access token é curto, apagar a conta limpa a sessão no cliente, e
    // toda consulta filtra por `userId` — um token órfão não encontra nada.
    request.user = {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
    };
  });

  /*
   * O handler de erro precisa ser registrado ANTES das rotas.
   *
   * Cada `app.register` cria um contexto encapsulado que captura o handler
   * vigente naquele instante. Registrado depois, ele ficava só na raiz e NENHUMA
   * rota o usava — e foi assim que o `ZodError` continuou vazando em JSON para a
   * tela mesmo depois do B2. Um teste pegou; a olho nu, não dava.
   */
  /**
   * B2: um único lugar que transforma erro de validação em 400 legível.
   *
   * Antes, um `ZodError` que escapasse de um `try/catch` virava **500** com o
   * JSON do erro inteiro no corpo — `code`, `expected`, `received`, `path` — e
   * era isso que chegava à tela. Agora toda rota que declara `schema` (ou que
   * deixa o Zod lançar) devolve a mesma coisa: 400 e uma frase.
   *
   * O formato `{statusCode, message}` é o mesmo de sempre: o cliente não muda.
   */
  app.setErrorHandler((error, request, reply) => {
    const zod = asZodError(error);
    if (zod) {
      // Validação falhando é vida normal, não incidente: fica em `warn`, senão o
      // log de produção vira uma parede de "erro" para cada campo mal digitado.
      app.log.warn({ issues: zod.issues }, 'corpo inválido');
      return reply.code(400).send({ statusCode: 400, message: zodMessage(zod) });
    }

    app.log.error(error);
    return reply.code(error.statusCode ?? 500).send({
      statusCode: error.statusCode ?? 500,
      message: error.message ?? 'Erro inesperado',
    });
  });

  await app.register(authRoutes, { prefix: '/auth' });
  await app.register(categoriesRoutes, { prefix: '/categories' });
  await app.register(tasksRoutes, { prefix: '/tasks' });
  await app.register(weekRoutes, { prefix: '/week' });
  await app.register(completionsRoutes, { prefix: '/completions' });
  await app.register(dashboardRoutes, { prefix: '/dashboard' });
  await app.register(pushRoutes, { prefix: '/push' });
  await app.register(notesRoutes,  { prefix: '/notes' });
  await app.register(goalsRoutes,  { prefix: '/goals' });
  await app.register(studyTimerRoutes, { prefix: '/study-timer' });
  await app.register(integrationsRoutes, { prefix: '/integrations' });
  await app.register(agendasRoutes, { prefix: '/agendas' });
  await app.register(convitesRoutes, { prefix: '/convites' });
  // As rotas por token ficam na raiz e fora do hook de autenticação (ver
  // PUBLIC_PATHS acima): quem as chama é o app de calendário do celular ou um
  // script de widget, que não têm sessão nenhuma.
  await app.register(publicIntegrationRoutes);
  await app.register(mcpRemoteRoutes);


  app.get('/health', async () => {
    const result = (await prisma.$queryRawUnsafe('SELECT 1 as ok')) as Array<{ ok: number }>;
    return { ok: true, db: result[0]?.ok === 1 };
  });

  return app;
}

export default buildApp;
