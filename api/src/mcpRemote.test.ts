/**
 * Prova que a rota /mcp fala o protocolo. Não toca no banco: as duas chamadas
 * testadas (initialize e tools/list) são resolvidas pelo SDK antes de qualquer
 * tool rodar. O DATABASE_URL é de mentira de propósito.
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';

const RPC = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };

describe('/mcp — handshake', () => {
  it('sem token, recusa em JSON-RPC e não em {statusCode}', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: RPC,
      payload: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    });
    expect(res.statusCode).toBe(401);
    const body = res.json();
    expect(body.jsonrpc).toBe('2.0');
    expect(body.error.message).toMatch(/inválido|ausente/i);
    expect(body.statusCode).toBeUndefined();
    await app.close();
  });

  it('token curto é recusado antes de consultar o banco', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp',
      headers: { ...RPC, authorization: 'Bearer curto' },
      payload: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});

/**
 * Com token válido: o protocolo de verdade.
 *
 * Só o `resolveToken` é simulado — é ele que vai ao banco. O transporte, o
 * handshake e o catálogo de tools são os reais, passando pelo Fastify com
 * `reply.hijack()`, que é justamente a parte que podia não funcionar.
 */
vi.mock('./modules/integrations/integrations.service.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveToken: async (kind: string, token: string) =>
    (kind === 'mcp' && token === 'x'.repeat(40)
      ? { userId: 'user-1', kind: 'mcp', enabled: true, options: { access: 'read' } }
      : null),
}));

const BOM = { ...RPC, authorization: `Bearer ${'x'.repeat(40)}` };

describe('/mcp — protocolo', () => {
  it('initialize devolve protocolVersion e o nome do servidor', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: {
        jsonrpc: '2.0', id: 1, method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'teste', version: '1.0.0' },
        },
      },
    });

    expect(res.statusCode).toBe(200);
    // Streamable HTTP responde em SSE: o JSON vem depois de `data: `.
    const payload = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    expect(payload.result.serverInfo.name).toBe('weekly');
    expect(payload.result.protocolVersion).toBeTruthy();
    await app.close();
  });

  it('tools/list anuncia weekly_get_week com descrição', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    });

    expect(res.statusCode).toBe(200);
    const payload = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    const tools = payload.result.tools as { name: string; description: string }[];
    expect(tools.map((t) => t.name)).toContain('weekly_get_week');
    expect(tools[0].description).toMatch(/ocorrências/i);
    await app.close();
  });
});
