import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';

/**
 * A Agenda não recebe feriado; a Semana recebe.
 *
 * Isto não é detalhe de tela. `GET /tasks` alimenta a Agenda, e os feriados
 * materializados são `Task` como qualquer outra — sem um filtro, apareciam na
 * lista com lápis e lixeira que não faziam nada (são `readOnly`) e empurravam os
 * itens de verdade para fora. O mesmo `listTasks` alimenta `week.service.ts`,
 * onde o feriado TEM de aparecer: é a única tela em que ele faz sentido.
 *
 * Por isso o teste olha o ARGUMENTO e não o resultado: o que se pode quebrar sem
 * perceber é alguém passar a chamar `listTasks` sem a opção, e aí o feriado
 * volta calado. Nenhum banco é tocado — o service inteiro é dublê.
 */

process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

/*
 * O dublê é tipado com a assinatura de verdade. `vi.fn(async () => [])` infere
 * parâmetros `[]`, e aí `calls[0][3]` não compila — o que derrubou um deploy:
 * o `tsc` do api compila os testes junto, e `vitest` não checa tipo.
 */
type ArgsListTasks = [
  userId: string,
  type?: 'RECURRING' | 'SCHEDULED',
  includeDeleted?: boolean,
  opcoes?: { includeExternal?: boolean },
];

const listTasks = vi.fn(async (..._args: ArgsListTasks) => [] as unknown[]);

vi.mock('./tasks.service.js', () => ({
  listTasks,
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  deletePastEvents: vi.fn(),
  addExtraOccurrence: vi.fn(),
}));

let app: FastifyInstance;
let token: string;

beforeAll(async () => {
  const { buildApp } = await import('../../app.js');
  const { createAccessToken } = await import('../../lib/auth.js');
  app = await buildApp();
  await app.ready();
  token = `Bearer ${createAccessToken({ sub: 'user-teste', email: 'a@b.c' })}`;
});

describe('GET /tasks deixa o feriado de fora', () => {
  it('pede explicitamente sem o que veio de integração', async () => {
    listTasks.mockClear();
    const res = await app.inject({
      method: 'GET', url: '/tasks', headers: { authorization: token },
    });
    expect(res.statusCode).toBe(200);
    expect(listTasks).toHaveBeenCalledWith(
      'user-teste', undefined, false, { includeExternal: false, visibility: 'visible', agenda: undefined },
    );
  });

  it('também ao filtrar por tipo, senão a aba Eventos traz feriado', async () => {
    listTasks.mockClear();
    await app.inject({
      method: 'GET', url: '/tasks?type=scheduled', headers: { authorization: token },
    });
    expect(listTasks.mock.calls[0]?.[3]).toMatchObject({ includeExternal: false });
  });
});

describe('o filtro é por igualdade, não por nulo', () => {
  /*
   * `externalSource` é `String @default("manual")` no schema — NUNCA é nulo.
   * Um `{ externalSource: null }` não daria erro de tipo em runtime: devolveria
   * lista vazia, e a Agenda ficaria em branco sem ninguém entender por quê.
   */
  it('o schema do Prisma continua com o default que o filtro assume', async () => {
    const { readFile } = await import('node:fs/promises');
    const schema = await readFile(
      new URL('../../../prisma/schema.prisma', import.meta.url), 'utf8',
    );
    expect(schema).toMatch(/externalSource\s+String\s+@default\("manual"\)/);
  });
});
