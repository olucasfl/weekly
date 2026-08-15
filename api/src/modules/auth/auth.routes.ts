import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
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

// Mensagens em pt-BR porque elas chegam na tela: o catch genérico do register engolia o
// motivo real ("senha curta" virava "Erro ao criar conta") e no login uma senha curta nem
// chegava a ser comparada — estourava como 500.
const registerInputSchema = z.object({
  name: z.string().trim().min(1, 'Informe seu nome'),
  email: z.string().trim().email('Email inválido'),
  password: z.string().min(6, 'A senha precisa ter no mínimo 6 caracteres'),
});

const loginInputSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const RATE_LIMIT_AUTH   = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
const RATE_LIMIT_STRICT = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post('/register', RATE_LIMIT_AUTH, async (request, reply) => {
    const parsed = registerInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ statusCode: 400, message: parsed.error.issues[0]?.message ?? 'Dados inválidos' });
    }

    try {
      const user = await registerUser(parsed.data);
      return reply.code(201).send(user);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const safe = msg === 'Email já cadastrado' ? msg : 'Erro ao criar conta. Tente novamente.';
      return reply.code(400).send({ statusCode: 400, message: safe });
    }
  });

  app.post('/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = loginInputSchema.safeParse(request.body);
    if (!parsed.success) {
      // Email malformado/senha vazia é credencial errada como qualquer outra — 401, não 500.
      return reply.code(401).send({ statusCode: 401, message: 'Credenciais inválidas' });
    }

    try {
      const result = await loginUser(parsed.data);
      return reply.send(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'EMAIL_NOT_VERIFIED') {
        return reply.code(403).send({ statusCode: 403, code: 'EMAIL_NOT_VERIFIED', message: 'Confirme seu email antes de fazer login.' });
      }
      if (msg === 'Credenciais inválidas') {
        return reply.code(401).send({ statusCode: 401, message: 'Credenciais inválidas' });
      }
      // Não expõe erros internos (Prisma, etc.)
      return reply.code(500).send({ statusCode: 500, message: 'Erro interno. Tente novamente.' });
    }
  });

  app.post('/refresh', RATE_LIMIT_STRICT, async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    try {
      const result = await refreshAccessToken(refreshToken ?? '');
      return reply.send(result);
    } catch (error) {
      return reply.code(401).send({ statusCode: 401, message: error instanceof Error ? error.message : 'Refresh inválido' });
    }
  });

  app.get('/me', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    const user = await findUserById(userId);
    if (!user) return reply.code(404).send({ statusCode: 404, message: 'Usuário não encontrado' });
    return reply.send({ ...user, studyTimerEnabled: isStudyTimerAllowed(user.id) });
  });

  // Verificação de email
  app.get('/verify-email', async (request, reply) => {
    const { token } = request.query as { token?: string };
    if (!token) return reply.code(400).send({ statusCode: 400, message: 'Token ausente' });
    try {
      await verifyEmail(token);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro' });
    }
  });

  app.post('/resend-verification', RATE_LIMIT_AUTH, async (request, reply) => {
    const { email } = request.body as { email?: string };
    if (!email) return reply.code(400).send({ statusCode: 400, message: 'Email ausente' });
    await resendVerification(email);
    return reply.send({ success: true });
  });

  // Redefinição de senha
  app.post('/forgot-password', RATE_LIMIT_AUTH, async (request, reply) => {
    const { email } = request.body as { email?: string };
    if (!email) return reply.code(400).send({ statusCode: 400, message: 'Email ausente' });
    await forgotPassword(email);
    return reply.send({ success: true });
  });

  app.post('/reset-password', RATE_LIMIT_AUTH, async (request, reply) => {
    const { token, password } = request.body as { token?: string; password?: string };
    if (!token || !password) return reply.code(400).send({ statusCode: 400, message: 'Dados ausentes' });
    if (password.length < 6) return reply.code(400).send({ statusCode: 400, message: 'Senha muito curta' });
    try {
      await resetPassword(token, password);
      return reply.send({ success: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      const safe = msg === 'Link inválido ou expirado' ? msg : 'Erro ao redefinir senha. Tente novamente.';
      return reply.code(400).send({ statusCode: 400, message: safe });
    }
  });

  app.patch('/profile', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    const { name, email } = request.body as { name?: string; email?: string };
    try {
      const user = await updateProfile(userId, { name, email });
      return reply.send(user);
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao atualizar perfil' });
    }
  });

  app.post('/change-password', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    const { currentPassword, newPassword } = request.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword) return reply.code(400).send({ statusCode: 400, message: 'Dados ausentes' });
    if (newPassword.length < 6) return reply.code(400).send({ statusCode: 400, message: 'Nova senha muito curta (mín. 6 caracteres)' });
    try {
      await changePassword(userId, currentPassword, newPassword);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro ao alterar senha' });
    }
  });

  app.delete('/account', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    try {
      await deleteAccount(userId);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(500).send({ statusCode: 500, message: 'Erro ao excluir conta' });
    }
  });

  app.get('/verify-email-change', async (request, reply) => {
    const { token } = request.query as { token?: string };
    if (!token) return reply.code(400).send({ statusCode: 400, message: 'Token ausente' });
    try {
      await verifyEmailChange(token);
      return reply.send({ success: true });
    } catch (error) {
      return reply.code(400).send({ statusCode: 400, message: error instanceof Error ? error.message : 'Erro' });
    }
  });

  app.post('/cancel-email-change', async (request, reply) => {
    const userId = request.user?.sub;
    if (!userId) return reply.code(401).send({ statusCode: 401, message: 'Não autenticado' });
    await cancelEmailChange(userId);
    return reply.send({ success: true });
  });
};
