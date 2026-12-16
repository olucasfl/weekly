/**
 * O token do MCP não fica em claro no banco.
 *
 * Sem banco: o Prisma é uma tabela em memória com o mesmo comportamento que
 * importa aqui — busca por igualdade no campo `token`, que é único.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = { id: string; userId: string; kind: string; enabled: boolean; token: string | null; options: object; lastUsedAt: Date | null };
const tabela: Linha[] = [];

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    integration: {
      findUnique: async ({ where }: { where: { token?: string; userId_kind?: { userId: string; kind: string } } }) =>
        tabela.find((l) => (where.token !== undefined
          ? l.token === where.token
          : l.userId === where.userId_kind!.userId && l.kind === where.userId_kind!.kind)) ?? null,
      findMany: async () => tabela,
      update: async ({ where, data }: { where: { id: string }; data: Partial<Linha> }) => {
        const l = tabela.find((x) => x.id === where.id)!;
        Object.assign(l, data);
        return l;
      },
      upsert: async ({ where, create, update }: { where: { userId_kind: { userId: string; kind: string } }; create: Partial<Linha>; update: Partial<Linha> }) => {
        const { userId, kind } = where.userId_kind;
        let l = tabela.find((x) => x.userId === userId && x.kind === kind);
        if (l) Object.assign(l, update);
        else { l = { id: `i${tabela.length}`, userId, kind, enabled: false, token: null, options: {}, lastUsedAt: null, ...create }; tabela.push(l); }
        return l;
      },
    },
  },
}));

import { hashToken, resolveToken, setIntegration } from './integrations.service.js';

beforeEach(() => { tabela.length = 0; });

describe('token do MCP guardado como hash', () => {
  it('ligar devolve o token em claro uma vez, e o banco guarda só o hash', async () => {
    const res = await setIntegration('u1', 'mcp', { enabled: true });
    expect(res.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tabela[0].token).toBe(hashToken(res.token!));
    expect(tabela[0].token).not.toBe(res.token);
  });

  it('as chamadas seguintes nunca devolvem o hash à tela', async () => {
    await setIntegration('u1', 'mcp', { enabled: true });
    const de_novo = await setIntegration('u1', 'mcp', { options: { access: 'readwrite' } });
    expect(de_novo.token).toBeNull();
    expect(de_novo.hasToken).toBe(true);
  });

  it('o token em claro autentica; o hash, apresentado como token, não', async () => {
    const { token } = await setIntegration('u1', 'mcp', { enabled: true });
    expect((await resolveToken('mcp', token!))?.userId).toBe('u1');
    // Quem tem uma cópia do banco tem o hash. Isso não pode bastar para entrar.
    expect(await resolveToken('mcp', hashToken(token!))).toBeNull();
  });

  it('token antigo, em claro no banco, ainda entra e já vira hash', async () => {
    const antigo = 'a'.repeat(43);
    tabela.push({ id: 'i0', userId: 'u1', kind: 'mcp', enabled: true, token: antigo, options: {}, lastUsedAt: null });
    expect((await resolveToken('mcp', antigo))?.userId).toBe('u1');
    expect(tabela[0].token).toBe(hashToken(antigo));
    // E continua entrando depois da regravação.
    expect((await resolveToken('mcp', antigo))?.userId).toBe('u1');
  });

  it('integração desligada não autentica', async () => {
    const { token } = await setIntegration('u1', 'mcp', { enabled: true });
    await setIntegration('u1', 'mcp', { enabled: false });
    expect(await resolveToken('mcp', token!)).toBeNull();
  });

  it('girar o token invalida o anterior', async () => {
    const um = (await setIntegration('u1', 'mcp', { enabled: true })).token!;
    const dois = (await setIntegration('u1', 'mcp', { rotate: true })).token!;
    expect(await resolveToken('mcp', um)).toBeNull();
    expect((await resolveToken('mcp', dois))?.userId).toBe('u1');
  });

  it('ics e widget continuam em claro (a tela precisa mostrar o endereço)', async () => {
    const res = await setIntegration('u1', 'ics', { enabled: true });
    expect(tabela[0].token).toBe(res.token);
  });
});
