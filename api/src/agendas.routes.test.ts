/** As rotas de agenda: quem entra, quem não entra — sem banco. */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';

vi.mock('./modules/integrations/integrations.service.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveToken: async (kind: string, token: string) =>
    (kind === 'mcp' && token === 'x'.repeat(40)
      ? { userId: 'u1', kind: 'mcp', enabled: true, options: { access: 'readwrite' } }
      : null),
}));

/** Corpo válido para cada rota: a validação roda ANTES do hook de auth, e o que se testa aqui é o hook. */
function corpo(method: string, url: string) {
  if (method === 'POST' && url === '/agendas') return { name: 'A', color: '#000000' };
  if (method === 'PATCH' && url.includes('/members/')) return { role: 'VIEW' };
  return {};
}

async function chamar(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, auth?: string) {
  const app = await buildApp();
  const res = await app.inject({ method, url, headers: auth ? { authorization: `Bearer ${auth}` } : {}, payload: method === 'GET' ? undefined : corpo(method, url) });
  await app.close();
  return res;
}

describe('agendas: portas', () => {
  it.each([
    ['GET', '/agendas'], ['POST', '/agendas'], ['GET', '/agendas/abc'], ['GET', '/agendas/abc/members'],
    ['GET', '/agendas/abc/atividade'], ['POST', '/agendas/abc/invite'],
  ] as const)('%s %s sem login é 401', async (m, u) => {
    expect((await chamar(m, u)).statusCode).toBe(401);
  });

  it('aceitar convite exige login', async () => {
    expect((await chamar('POST', `/convites/${'C'.repeat(32)}/aceitar`)).statusCode).toBe(401);
  });

  it.each([
    ['GET', '/agendas'], ['POST', '/agendas'], ['GET', '/agendas/abc/members'],
    ['PATCH', '/agendas/abc/members/u2'], ['POST', '/agendas/abc/invite'], ['GET', '/agendas/abc/atividade'],
    ['POST', `/convites/${'C'.repeat(32)}/aceitar`],
  ] as const)('token do MCP não alcança %s %s — a IA nunca mexe em pessoas', async (m, u) => {
    const res = await chamar(m, u, 'x'.repeat(40));
    expect(res.statusCode).toBe(403);
  });

  it('a prévia do convite é pública, mas código malformado é 400 sem ir ao banco', async () => {
    const res = await chamar('GET', '/convites/curto');
    expect(res.statusCode).toBe(400);
  });

  it('criar agenda recusa cor que não é hex e nome vazio', async () => {
    const app = await buildApp();
    const { createAccessToken } = await import('./lib/auth.js');
    const token = createAccessToken({ id: 'u1', email: 'a@b.c' } as never);
    const ruim = await app.inject({
      method: 'POST', url: '/agendas', headers: { authorization: `Bearer ${token}` },
      payload: { name: '', color: 'verde' },
    });
    expect(ruim.statusCode).toBe(400);
    await app.close();
  });
});
