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
/** Mutável para o mesmo arquivo testar os dois escopos. */
const ESCOPO = { atual: 'read' };

vi.mock('./modules/integrations/integrations.service.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveToken: async (kind: string, token: string) =>
    (kind === 'mcp' && token === 'x'.repeat(40)
      ? { userId: 'user-1', kind: 'mcp', enabled: true, options: { access: ESCOPO.atual } }
      : null),
}));

vi.mock('./modules/agendas/agendas.service.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listAgendas: async () => [{ id: 'ag1', name: 'Igreja', role: 'PARTICIPATE', memberCount: 3 }],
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
    expect(tools.find((x) => x.name === 'weekly_get_week')!.description).toMatch(/ocorrências/i);
    await app.close();
  });
});

/** Chama uma tool e devolve o texto que ela produziu. */
async function callTool(name: string, args: Record<string, unknown> = {}) {
  const app = await buildApp();
  const res = await app.inject({
    method: 'POST', url: '/mcp', headers: BOM,
    payload: { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } },
  });
  const body = res.body.includes('data: ')
    ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
    : res.json();
  await app.close();
  return body;
}

describe('/mcp — o catálogo de tools', () => {
  it('anuncia exatamente as dezenove', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
    });
    const body = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    const nomes = (body.result.tools as { name: string }[]).map((t) => t.name).sort();
    expect(nomes).toEqual([
      'weekly_add_extra_day',
      'weekly_create_category',
      'weekly_create_goal',
      'weekly_create_item',
      'weekly_delete_category',
      'weekly_delete_item',
      'weekly_get_note',
      'weekly_get_week',
      'weekly_list_agendas',
      'weekly_list_categories',
      'weekly_list_goals',
      'weekly_list_items',
      'weekly_mark',
      'weekly_mark_step',
      'weekly_set_goal_progress',
      'weekly_set_note',
      'weekly_update_category',
      'weekly_update_goal',
      'weekly_update_item',
    ]);
    await app.close();
  });

  it('toda tool tem descrição — é por ela que o modelo escolhe', async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} },
    });
    const body = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    for (const t of body.result.tools as { name: string; description?: string }[]) {
      expect(t.description, `${t.name} sem descrição`).toBeTruthy();
      expect(t.description!.length).toBeGreaterThan(40);
    }
    await app.close();
  });
});

describe('/mcp — escopo "só ler" trava a escrita no servidor', () => {
  /*
   * A descrição é o que de fato leva o cliente a perguntar: ela entra no
   * contexto do modelo junto com o nome da tool. Sem esta frase, "adiciona hoje
   * 15h projeto da faculdade" virava um item sem categoria, criado calado.
   */
  it('criar manda perguntar a categoria antes', async () => {
    ESCOPO.atual = 'readwrite';
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} },
    });
    const payload = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    const tools = payload.result.tools as { name: string; description: string }[];
    const criar = tools.find((t) => t.name === 'weekly_create_item')!;
    expect(criar.description).toMatch(/weekly_list_categories/);
    expect(criar.description).toMatch(/PERGUNTE/);
    await app.close();
  });

  it('criar é recusado, e a recusa explica como liberar', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_create_item', {
      title: 'não deve existir', type: 'SCHEDULED', startTime: '10:00', date: '2026-12-20',
    });
    const texto = body.result.content[0].text;
    expect(texto).toMatch(/só de leitura/i);
    expect(texto).toMatch(/Ler e escrever/);
  });

  it('marcar também é recusado', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_mark', { taskId: 'x', date: '2026-12-10', done: true });
    expect(body.result.content[0].text).toMatch(/só de leitura/i);
  });

  it('editar também é recusado', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_update_item', { id: 'x', patch: { title: 'novo' } });
    expect(body.result.content[0].text).toMatch(/só de leitura/i);
  });

  it('apagar também é recusado', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_delete_item', { id: 'x' });
    expect(body.result.content[0].text).toMatch(/só de leitura/i);
  });

  // A conferência do patch roda antes de qualquer Prisma: dá para testar sem banco.
  it('editar recusa data malformada em pausedUntil, sem gravar', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_update_item', { id: 'x', patch: { pausedUntil: 'março' } });
    expect(JSON.stringify(body)).toMatch(/YYYY-MM-DD/);
  });

  it('editar recusa campo desconhecido em vez de ignorar', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_update_item', { id: 'x', patch: { deletedAt: '2026-12-13' } });
    expect(JSON.stringify(body)).toMatch(/deletedAt/);
  });

  it('a descrição de editar cita pausedUntil', async () => {
    ESCOPO.atual = 'readwrite';
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 6, method: 'tools/list', params: {} },
    });
    const body = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    const editar = (body.result.tools as { name: string; description: string }[])
      .find((t) => t.name === 'weekly_update_item')!;
    expect(editar.description).toMatch(/pausedUntil/);
    await app.close();
  });

  it('a tool continua no catálogo mesmo sem permissão, para o Claude saber explicar', async () => {
    ESCOPO.atual = 'read';
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} },
    });
    const body = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    expect((body.result.tools as { name: string }[]).map((t) => t.name))
      .toContain('weekly_create_item');
    await app.close();
  });
});

describe('/mcp — as portas estreitas, agora que qualquer pessoa pode ligar', () => {
  it('weekly_get_week recusa faixa de mais de 400 dias, sem ir ao banco', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_get_week', { weekStart: '2026-01-01', to: '9999-12-31' });
    expect(body.result.content[0].text).toMatch(/400 dias/);
  });

  it('weekly_get_week recusa data que não é data', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_get_week', { weekStart: 'amanhã' });
    expect(body.result.content[0].text).toMatch(/YYYY-MM-DD/);
  });

  it('criar recusa o que o app recusa: mensal sem dia do mês', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_create_item', {
      title: 'Academia', type: 'RECURRING', startTime: '07:00', recurrenceType: 'monthly_date', agendaIds: ['personal'],
    });
    expect(body.result.content[0].text).toMatch(/dia do mês/);
  });

  it('criar SEM agendaIds não cria nada e manda perguntar, listando as agendas', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_create_item', {
      title: 'Ensaio', type: 'SCHEDULED', startTime: '10:00', date: '2026-12-20',
    });
    const texto = body.result.content[0].text;
    expect(texto).toMatch(/Nada foi criado/);
    expect(texto).toMatch(/Pergunte/);
    expect(texto).toMatch(/Igreja/);
    expect(texto).toMatch(/personal/);
  });

  it('weekly_list_agendas devolve a Pessoal e as compartilhadas com o papel', async () => {
    ESCOPO.atual = 'read';
    const body = await callTool('weekly_list_agendas', {});
    const lista = JSON.parse(body.result.content[0].text);
    expect(lista).toEqual([
      expect.objectContaining({ id: 'personal', nome: 'Pessoal' }),
      expect.objectContaining({ id: 'ag1', nome: 'Igreja', papel: 'PARTICIPATE' }),
    ]);
  });

  it('criar recusa título gigante', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_create_item', {
      title: 'x'.repeat(201), type: 'SCHEDULED', startTime: '10:00', date: '2026-12-20', agendaIds: ['personal'],
    });
    expect(body.result.content[0].text).toMatch(/Título muito longo/);
  });

  it('editar recusa horário malformado', async () => {
    ESCOPO.atual = 'readwrite';
    const body = await callTool('weekly_update_item', { id: 'x', patch: { startTime: '7h' } });
    expect(JSON.stringify(body)).toMatch(/HH:MM/);
  });
});

describe('/mcp — categorias, metas e anotações', () => {
  async function chamar(nome: string, args: Record<string, unknown>) {
    const app = await buildApp();
    const res = await app.inject({
      method: 'POST', url: '/mcp', headers: BOM,
      payload: { jsonrpc: '2.0', id: 50, method: 'tools/call', params: { name: nome, arguments: args } },
    });
    const body = res.body.includes('data: ')
      ? JSON.parse(res.body.split('data: ')[1].split('\n')[0])
      : res.json();
    await app.close();
    return body.result.content[0].text as string;
  }

  it('no escopo "só ler", todas as escritas novas são recusadas', async () => {
    ESCOPO.atual = 'read';
    const escritas: [string, Record<string, unknown>][] = [
      ['weekly_create_category', { name: 'Saúde', color: '#00ff00' }],
      ['weekly_update_category', { id: 'c1', name: 'X' }],
      ['weekly_delete_category', { id: 'c1' }],
      ['weekly_create_goal', { title: 'Ler', target: 3 }],
      ['weekly_update_goal', { id: 'g1', target: 2 }],
      ['weekly_set_goal_progress', { id: 'g1', count: 1 }],
      ['weekly_set_note', { content: 'oi' }],
      ['weekly_mark_step', { taskId: 't', stepId: 's', date: '2026-12-16', done: true }],
      ['weekly_add_extra_day', { taskId: 't', date: '2026-12-16' }],
    ];
    for (const [nome, args] of escritas) {
      expect(await chamar(nome, args), nome).toMatch(/só de leitura/);
    }
  });

  it('criar categoria recusa cor que não é hex, sem ir ao banco', async () => {
    ESCOPO.atual = 'readwrite';
    expect(await chamar('weekly_create_category', { name: 'Saúde', color: 'verde' })).toMatch(/hex/i);
  });

  it('criar categoria recusa nome vazio', async () => {
    ESCOPO.atual = 'readwrite';
    expect(await chamar('weekly_create_category', { name: '', color: '#00ff00' })).toMatch(/nome/i);
  });

  it('criar meta recusa alvo fora de 1–99', async () => {
    ESCOPO.atual = 'readwrite';
    expect(await chamar('weekly_create_goal', { title: 'Ler', target: 500 })).toBeTruthy();
    expect(await chamar('weekly_create_goal', { title: 'Ler', target: 500 })).toMatch(/erro|99|menor|maior/i);
  });

  it('anotação, etapa e dia extra recusam data malformada', async () => {
    ESCOPO.atual = 'readwrite';
    expect(await chamar('weekly_set_note', { content: 'x', date: 'ontem' })).toMatch(/YYYY-MM-DD/);
    expect(await chamar('weekly_mark_step', { taskId: 't', stepId: 's', date: '12/16', done: true })).toMatch(/YYYY-MM-DD/);
    expect(await chamar('weekly_add_extra_day', { taskId: 't', date: 'amanhã' })).toMatch(/YYYY-MM-DD/);
    expect(await chamar('weekly_mark', { taskId: 't', date: 'hoje', done: true })).toMatch(/YYYY-MM-DD/);
  });
});
