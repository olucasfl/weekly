/**
 * Um token de serviço do MCP alcança a agenda e mais nada.
 *
 * Todos os casos aqui são decididos no hook de autenticação, antes de qualquer
 * rota ou Prisma — por isso o `DATABASE_URL` é de mentira. O único simulado é o
 * `resolveToken`, que é quem iria ao banco.
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';

vi.mock('./modules/integrations/integrations.service.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveToken: async (kind: string, token: string) =>
    (kind === 'mcp' && token === 'x'.repeat(40)
      ? { userId: 'user-1', kind: 'mcp', enabled: true, options: { access: 'readwrite' } }
      : null),
}));

const headers = { authorization: `Bearer ${'x'.repeat(40)}` };

async function chamar(method: 'GET' | 'DELETE' | 'PATCH' | 'POST', url: string) {
  const app = await buildApp();
  const res = await app.inject({ method, url, headers, payload: method === 'GET' ? undefined : {} });
  await app.close();
  return res;
}

describe('token de serviço: só a agenda', () => {
  it.each([
    ['DELETE', '/auth/account'],
    ['PATCH', '/auth/profile'],
    ['GET', '/integrations'],
    ['PATCH', '/integrations/mcp'],
    ['PATCH', '/integrations/ics'],
    ['GET', '/push/public-key'],
    ['GET', '/study-timer/session'],
    ['GET', '/dashboard'],
  ] as const)('%s %s é recusado com 403', async (method, url) => {
    const res = await chamar(method, url);
    expect(res.statusCode).toBe(403);
    expect(res.json().message).toMatch(/só alcança a agenda/);
  });

  it('não apaga de vez nem em lote', async () => {
    expect((await chamar('DELETE', '/tasks/abc?scope=all')).statusCode).toBe(403);
    expect((await chamar('DELETE', '/tasks/scheduled/past')).statusCode).toBe(403);
  });

  it('as rotas da agenda passam pelo hook (e caem na validação, sem banco)', async () => {
    // 400 de validação = o hook deixou passar e a rota começou a trabalhar.
    expect((await chamar('GET', '/week?from=nao-e-data')).statusCode).toBe(400);
  });

  it('não apaga categoria nem meta com o token', async () => {
    expect((await chamar('DELETE', '/categories/abc')).statusCode).toBe(403);
    expect((await chamar('DELETE', '/goals/abc')).statusCode).toBe(403);
  });

  it('um caminho disfarçado não passa na lista', async () => {
    expect((await chamar('GET', '//auth/me')).statusCode).toBe(403);
    expect((await chamar('GET', '/tasksx')).statusCode).toBe(403);
  });
});
