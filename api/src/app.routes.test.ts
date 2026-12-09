import { beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

/**
 * As rotas sobem, e corpo inválido vira 400 legível (B2).
 *
 * Estes testes **não tocam o banco**. Todos usam `app.inject()` com uma carga que
 * o schema recusa: o Fastify valida antes do handler, responde, e nenhum Prisma
 * chega a ser chamado. É de propósito — este projeto roda contra um Postgres de
 * verdade, e um teste que escreve nele não é um teste, é um incidente.
 *
 * O que eles protegem:
 *
 * 1. **Toda rota registra.** Um `schema` malformado derruba o `buildApp()`, e
 *    antes disso só se descobriria no deploy.
 * 2. **Erro de validação é 400, não 500.** Antes do B2, um `ZodError` que
 *    escapasse de um try/catch virava 500 com o JSON do erro inteiro no corpo.
 * 3. **A mensagem é uma frase.** Não `[{"code":"invalid_type","expected"...}]`.
 */

// O `.env` deste projeto aponta para o banco de produção. Um valor bobo aqui,
// posto ANTES do import do app, garante que nem por engano alguém se conecte —
// o dotenv não sobrescreve o que já existe em `process.env`.
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

let app: FastifyInstance;

beforeAll(async () => {
  const { buildApp } = await import('./app.js');
  app = await buildApp();
  await app.ready();
});

/** Um token de acesso válido, para passar pelo hook sem ir ao banco (B3). */
async function auth(): Promise<string> {
  const { createAccessToken } = await import('./lib/auth.js');
  return `Bearer ${createAccessToken({ sub: 'user-teste', email: 'a@b.c' })}`;
}

describe('o app sobe inteiro', () => {
  it('registra todas as rotas sem explodir', () => {
    // `printRoutes()` desenha a árvore de prefixos (`w/eek`), então procurar a
    // string "week" nela não funciona. `hasRoute` pergunta pelo que importa.
    const esperadas: [string, string][] = [
      ['POST', '/auth/login'], ['GET', '/auth/me'],
      ['GET', '/tasks'], ['POST', '/tasks'], ['PATCH', '/tasks/:id'],
      ['DELETE', '/tasks/scheduled/past'], ['POST', '/tasks/:id/extra-days'],
      ['GET', '/week'], ['PUT', '/completions'], ['PATCH', '/completions'],
      ['GET', '/goals'], ['PUT', '/goals/:id/progress'],
      ['GET', '/categories'], ['GET', '/notes'], ['PUT', '/notes'],
      ['GET', '/dashboard'], ['GET', '/dashboard/item/:taskId'],
      ['GET', '/push/public-key'], ['POST', '/push/subscribe'],
      ['GET', '/integrations'], ['PATCH', '/integrations/:kind'],
      ['GET', '/calendar/:file'], ['GET', '/widget'], ['GET', '/health'],
    ];
    for (const [method, url] of esperadas) {
      expect(app.hasRoute({ method: method as 'GET', url }), `${method} ${url}`).toBe(true);
    }
  });

  it('serve a chave pública do push sem tocar o banco', async () => {
    const res = await app.inject({ method: 'GET', url: '/push/public-key', headers: { authorization: await auth() } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('publicKey');
  });
});

describe('validação devolve 400 com frase legível', () => {
  it('data fora do formato ISO', async () => {
    const res = await app.inject({
      method: 'PUT', url: '/completions',
      headers: { authorization: await auth() },
      payload: { taskId: 'abc', date: '10/06/2026', done: true },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('YYYY-MM-DD');
    // E não o ZodError cru, que era o que ia para a tela.
    expect(res.json().message).not.toContain('invalid_');
  });

  it('cor de categoria que não é hex', async () => {
    const res = await app.inject({
      method: 'POST', url: '/categories',
      headers: { authorization: await auth() },
      payload: { name: 'Saúde', color: 'azul' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('hex');
  });

  it('rotina mensal sem o dia do mês', async () => {
    // B7: era isto que deixava gravar uma rotina que nunca aparecia em dia nenhum.
    const res = await app.inject({
      method: 'POST', url: '/tasks',
      headers: { authorization: await auth() },
      payload: {
        title: 'Pagar aluguel', type: 'RECURRING', weekdays: [],
        startTime: '09:00', recurrenceType: 'monthly_date',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('dia do mês');
  });

  it('evento sem data', async () => {
    const res = await app.inject({
      method: 'POST', url: '/tasks',
      headers: { authorization: await auth() },
      payload: { title: 'Consulta', type: 'SCHEDULED', weekdays: [], startTime: '09:00' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('data');
  });

  it('hora de fim antes da de início', async () => {
    const res = await app.inject({
      method: 'POST', url: '/tasks',
      headers: { authorization: await auth() },
      payload: {
        title: 'Academia', type: 'SCHEDULED', weekdays: [], date: '2026-06-10',
        startTime: '18:00', endTime: '07:00',
      },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('antes do começo');
  });

  it('faixa de semana invertida', async () => {
    const res = await app.inject({
      method: 'GET', url: '/week?from=2026-06-20&to=2026-06-10',
      headers: { authorization: await auth() },
    });
    expect(res.statusCode).toBe(400);
  });

  it('`weekStart` ausente nas metas', async () => {
    const res = await app.inject({
      method: 'GET', url: '/goals',
      headers: { authorization: await auth() },
    });
    expect(res.statusCode).toBe(400);
  });

  it('integração que não existe é 400, não 500', async () => {
    const res = await app.inject({
      method: 'PATCH', url: '/integrations/telepatia',
      headers: { authorization: await auth() },
      payload: { enabled: true },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('o que é protegido continua protegido', () => {
  it('sem token, 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/tasks' });
    expect(res.statusCode).toBe(401);
  });

  it('token inventado, 401', async () => {
    const res = await app.inject({
      method: 'GET', url: '/tasks',
      headers: { authorization: 'Bearer nao-e-um-jwt' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('login com email malformado responde 401, nunca 400', async () => {
    // Se respondesse 400 "email inválido", contaria a quem está adivinhando que
    // aquele endereço nem tem formato de email. Credencial errada é sempre 401.
    const res = await app.inject({
      method: 'POST', url: '/auth/login',
      payload: { email: 'nao-e-email', password: 'x' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Credenciais inválidas');
  });

  it('o .ics de um token curto demais é 404, não 401', async () => {
    // 401 confirmaria que o endereço existe e que falta credencial. 404 não
    // conta nada — nem que há um calendário ali.
    //
    // Token curto de propósito: `resolveToken` descarta por tamanho ANTES de
    // consultar o banco, e assim este teste continua sem tocar o Postgres.
    const res = await app.inject({ method: 'GET', url: '/calendar/curto.ics' });
    expect(res.statusCode).toBe(404);
  });

  it('o widget sem token é 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/widget' });
    expect(res.statusCode).toBe(404);
  });
});
