import { z } from 'zod';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  loginUser,
  refreshAccessToken,
  registerUser,
  findUserById,
  verifyEmail,
  forgotPassword,
  resetPassword,
  resendVerification,
  updateProfile,
  changePassword,
  deleteAccount,
  verifyEmailChange,
  cancelEmailChange,
} from './auth.service.js';
import { isStudyTimerAllowed } from '../../lib/studyTimerAccess.js';
import { notFound, requireUser } from '../../lib/routes.js';

/*
 * B2: as rotas de auth declaram schema, como as outras.
 *
 * Com uma exceção que vale explicar, porque parece inconsistência e não é: o
 * **login** continua validando à mão. Declarar o schema faria o Fastify devolver
 * **400 "email inválido"** antes do handler — e isso conta a quem está tentando
 * adivinhar que aquele email nem tem formato de email, uma diferença de resposta
 * que não deveria existir. Credencial errada é 401, sempre, qualquer que seja o
 * motivo.
 *
 * As mensagens estão em pt-BR porque elas chegam à tela.
 */

const email = z.string().trim().email('Email inválido');
const password = z.string().min(6, 'A senha precisa ter no mínimo 6 caracteres');
const token = z.string().min(10, 'Link inválido');

const loginInputSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const RATE_LIMIT_AUTH   = { max: 10, timeWindow: '1 minute' };
const RATE_LIMIT_STRICT = { max: 20, timeWindow: '1 minute' };

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post('/register', {
    config: { rateLimit: RATE_LIMIT_AUTH },
    schema: {
      body: z.object({
        name: z.string().trim().min(1, 'Informe seu nome').max(80),
        email,
        password,
      }),
    },
  }, async (request, reply) => {
    try {
      return reply.code(201).send(await registerUser(request.body));
    } catch (error) {
      // "Email já cadastrado" pode sair; o resto, não. Um erro do Prisma aqui
      // contaria a estrutura do banco a quem está só criando conta.
      const msg = error instanceof Error ? error.message : '';
      const safe = msg === 'Email já cadastrado' ? msg : 'Erro ao criar conta. Tente novamente.';
      return reply.code(400).send({ statusCode: 400, message: safe });
    }
  });

  app.post('/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = loginInputSchema.safeParse(request.body);
    if (!parsed.success) {
      // Email malformado ou senha vazia é credencial errada como qualquer outra:
      // 401, e nada sobre o que estava errado. Ver o comentário no topo.
      return reply.code(401).send({ statusCode: 401, message: 'Credenciais inválidas' });
    }

    try {
      return reply.send(await loginUser(parsed.data));
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'EMAIL_NOT_VERIFIED') {
        return reply.code(403).send({
          statusCode: 403, code: 'EMAIL_NOT_VERIFIED',
          message: 'Confirme seu email antes de fazer login.',
        });
      }
      if (msg === 'Credenciais inválidas') {
        return reply.code(401).send({ statusCode: 401, message: 'Credenciais inválidas' });
      }
      return reply.code(500).send({ statusCode: 500, message: 'Erro interno. Tente novamente.' });
    }
  });

  app.post('/refresh', {
    config: { rateLimit: RATE_LIMIT_STRICT },
    schema: { body: z.object({ refreshToken: z.string().min(1) }) },
  }, async (request, reply) => {
    try {
      return reply.send(await refreshAccessToken(request.body.refreshToken));
    } catch (error) {
      return reply.code(401).send({
        statusCode: 401,
        message: error instanceof Error ? error.message : 'Refresh inválido',
      });
    }
  });

  app.get('/me', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    const user = await findUserById(userId);
    if (!user) throw notFound('Usuário não encontrado');
    return { ...user, studyTimerEnabled: isStudyTimerAllowed(user.id) };
  });

  /* ─── verificação de email ─────────────────────────────────────────────── */

  app.get('/verify-email', {
    schema: { querystring: z.object({ token }) },
  }, async (request, reply) => {
    try {
      await verifyEmail(request.query.token);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'Link inválido ou expirado',
      });
    }
  });

  app.post('/resend-verification', {
    config: { rateLimit: RATE_LIMIT_AUTH },
    schema: { body: z.object({ email }) },
  }, async (request) => {
    // Resposta igual exista ou não a conta: senão o endpoint vira um verificador
    // de quem tem cadastro aqui.
    await resendVerification(request.body.email);
    return { success: true };
  });

  /* ─── redefinição de senha ─────────────────────────────────────────────── */

  app.post('/forgot-password', {
    config: { rateLimit: RATE_LIMIT_AUTH },
    schema: { body: z.object({ email }) },
  }, async (request) => {
    await forgotPassword(request.body.email);
    return { success: true };
  });

  app.post('/reset-password', {
    config: { rateLimit: RATE_LIMIT_AUTH },
    schema: { body: z.object({ token, password }) },
  }, async (request, reply) => {
    try {
      await resetPassword(request.body.token, request.body.password);
      return reply.send({ success: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const safe = msg === 'Link inválido ou expirado' ? msg : 'Erro ao redefinir senha. Tente novamente.';
      return reply.code(400).send({ statusCode: 400, message: safe });
    }
  });

  /* ─── conta ────────────────────────────────────────────────────────────── */

  app.patch('/profile', {
    schema: {
      body: z.object({
        name: z.string().trim().min(1).max(80).optional(),
        email: email.optional(),
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    try {
      return reply.send(await updateProfile(userId, request.body));
    } catch (error) {
      return reply.code(400).send({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'Erro ao atualizar perfil',
      });
    }
  });

  app.post('/change-password', {
    schema: {
      body: z.object({
        currentPassword: z.string().min(1, 'Informe a senha atual'),
        newPassword: password,
      }),
    },
  }, async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    try {
      await changePassword(userId, request.body.currentPassword, request.body.newPassword);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'Erro ao alterar senha',
      });
    }
  });

  app.delete('/account', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;

    try {
      await deleteAccount(userId);
      return reply.send({ success: true });
    } catch {
      // Apagar conta cascateia por oito tabelas: o motivo real fica no log, não
      // na tela de quem já decidiu ir embora.
      return reply.code(500).send({ statusCode: 500, message: 'Erro ao excluir conta' });
    }
  });

  /* ─── troca de email ───────────────────────────────────────────────────── */

  app.get('/verify-email-change', {
    schema: { querystring: z.object({ token }) },
  }, async (request, reply) => {
    try {
      await verifyEmailChange(request.query.token);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({
        statusCode: 400,
        message: error instanceof Error ? error.message : 'Link inválido ou expirado',
      });
    }
  });

  app.post('/cancel-email-change', async (request, reply) => {
    const userId = requireUser(request, reply);
    if (!userId) return reply;
    await cancelEmailChange(userId);
    return { success: true };
  });
};
