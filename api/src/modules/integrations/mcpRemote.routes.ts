/**
 * MCP remoto — a mesma coisa que o `mcp/` faz, só que pela rede.
 *
 * O servidor de `mcp/` é stdio: ele roda na máquina da pessoa e conversa por
 * entrada e saída de texto. Isso significa que **só funciona com o computador
 * ligado**, e só no desktop. O celular, que é onde o Weekly de fato é usado,
 * fica de fora.
 *
 * Esta rota é o mesmo servidor, montado em HTTP, dentro da API que já está no
 * ar. Não há nada novo para hospedar: se a API responde, isto responde.
 *
 * ## Autenticação
 *
 * Não é OAuth. O conector do Claude permite mandar cabeçalhos fixos, então vem
 * `Authorization: Bearer <token do Weekly>` — o mesmo token que a tela de
 * Integrações gera, resolvido pelo mesmo `resolveToken`, com o mesmo escopo
 * (`read` ou `readwrite`). O hook global do `app.ts` não cobre esta rota porque
 * ela precisa responder em JSON-RPC, não em `{statusCode, message}`.
 *
 * ## Por que stateless
 *
 * `sessionIdGenerator: undefined`. Um transporte com sessão guarda conexão e
 * histórico em memória — e a API roda num host que pode reiniciar ou ter mais
 * de uma instância, onde a sessão da segunda chamada cai noutro processo e
 * some. Sem sessão, cada requisição se basta.
 */
import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { resolveToken } from './integrations.service.js';
import { loadWeek } from '../week/week.service.js';
import { todayISO, weekStartISO, weekEndISO } from '../../../../shared/src/dates.js';

/** O token vem no cabeçalho; devolve o dono e o escopo, ou null. */
async function userFromHeader(header: string | undefined) {
  const token = header?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const row = await resolveToken('mcp', token);
  if (!row) return null;
  const options = (row.options ?? {}) as { access?: string };
  return { userId: row.userId, canWrite: options.access === 'readwrite' };
}

/**
 * Monta um servidor por requisição.
 *
 * Parece desperdício, mas é o que o modo stateless pede: o servidor carrega o
 * usuário daquela chamada. Um servidor só, de vida longa, teria de descobrir de
 * quem é cada requisição — e aí um token vazaria para a conversa de outro.
 */
function buildServer(userId: string) {
  const server = new McpServer({ name: 'weekly', version: '1.0.0' });

  server.tool(
    'weekly_get_week',
    'Lê as ocorrências de uma semana com o estado de cada uma: feito, pulado, etapas. É daqui que se responde "o que tenho hoje?".',
    { weekStart: z.string().optional().describe('Segunda-feira da semana, YYYY-MM-DD. Omitido: a semana atual.') },
    async ({ weekStart }) => {
      const start = weekStart ?? weekStartISO(todayISO());
      const week = await loadWeek(userId, start, weekEndISO(start));
      return { content: [{ type: 'text' as const, text: JSON.stringify(week, null, 2) }] };
    },
  );

  return server;
}

export async function mcpRemoteRoutes(app: FastifyInstance) {
  app.post('/mcp', async (request, reply) => {
    const auth = await userFromHeader(request.headers.authorization);

    if (!auth) {
      // 401 em JSON-RPC, não no formato de erro da API: quem lê isto é um
      // cliente MCP, e o 401 é o que dispara o pedido de credencial dele.
      return reply.code(401).send({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Token ausente ou inválido' },
        id: null,
      });
    }

    const server = buildServer(auth.userId);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });

    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(request.raw, reply.raw, request.body);

    // O transporte já escreveu na resposta crua; o Fastify não deve tentar de novo.
    reply.hijack();
  });
}
