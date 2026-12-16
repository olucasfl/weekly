#!/usr/bin/env node
/**
 * Servidor MCP do Weekly (I7).
 *
 * Roda **na máquina do usuário**, por stdio, e fala com a API do Weekly por HTTP
 * com um token de serviço — o mesmo que a tela Perfil → Integrações gera. Não é
 * um agente e não vigia nada: só responde enquanto alguém conversa com o Claude.
 *
 * São poucas tools de propósito. Expor a API inteira daria uma superfície que
 * ninguém testa e que precisa ser mantida em dois lugares; estas cobrem o que
 * é desconfortável fazer no celular — cadastro em massa, consulta e depuração do
 * motor de recorrência ("por que a quinzenal não caiu nesta semana?").
 *
 *   WEEKLY_API_URL=https://… WEEKLY_TOKEN=… npx weekly-mcp
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const API = (process.env.WEEKLY_API_URL ?? 'http://localhost:3333').replace(/\/+$/, '');
const TOKEN = process.env.WEEKLY_TOKEN ?? '';

if (!TOKEN) {
  // stderr, nunca stdout: stdout é o canal do protocolo, e uma linha solta ali
  // quebra o handshake com uma mensagem que ninguém consegue interpretar.
  process.stderr.write(
    'weekly-mcp: falta WEEKLY_TOKEN.\n' +
    'Gere um em Perfil → Integrações → Conectar uma IA (MCP).\n',
  );
  process.exit(1);
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`,
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  if (!res.ok) {
    // A mensagem da API vai inteira para o Claude: é ela que diz "este token é só
    // de leitura" ou "rotina mensal precisa do dia do mês", e é isso que resolve.
    let message = text;
    try { message = (JSON.parse(text) as { message?: string }).message ?? text; } catch { /* texto cru */ }
    throw new Error(`${res.status}: ${message}`);
  }
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

/** Toda tool devolve texto: é o que o Claude lê. JSON cru, para ele poder citar. */
function asText(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

/** `agendaIds` da IA → o que a API entende: `"personal"` vira `inPersonal`. */
function lugares(agendaIds: string[]) {
  return { inPersonal: agendaIds.includes('personal'), agendaIds: agendaIds.filter((a) => a !== 'personal') };
}

const server = new McpServer({ name: 'weekly', version: '1.0.0' });

/* ─── 1. a semana ─────────────────────────────────────────────────────────── */

server.tool(
  'weekly_get_week',
  'Lê as ocorrências de uma semana (ou de uma faixa de datas) com o estado de cada uma: feito, pulado, etapas. É daqui que se responde "o que tenho hoje?" e "por que esta rotina não apareceu?".',
  {
    weekStart: z.string().describe('Primeiro dia da faixa, YYYY-MM-DD. Segunda ou domingo, conforme a preferência do usuário.'),
    to: z.string().optional().describe('Último dia da faixa, YYYY-MM-DD. Sem ele, são 7 dias.'),
    agendaId: z.string().optional().describe('Só desta agenda: "personal" ou o id de weekly_list_agendas. Omitido: todas.'),
  },
  async ({ weekStart, to, agendaId }) => {
    // A API lê `from`/`to` (ou `start` para 7 dias); `weekStart` não existe lá.
    const qs = new URLSearchParams(to ? { from: weekStart, to } : { start: weekStart });
    if (agendaId) qs.set('agenda', agendaId);
    return asText(await call(`/week?${qs}`));
  },
);

/* ─── 2. a lista de itens ─────────────────────────────────────────────────── */

server.tool(
  'weekly_list_items',
  'Lista as rotinas e eventos cadastrados (da Pessoal e das agendas compartilhadas), com a regra de recorrência de cada um e em quais agendas está. Diferente de weekly_get_week: aqui são os ITENS (a regra), lá são as OCORRÊNCIAS (os dias em que ela cai).',
  { agendaId: z.string().optional().describe('"personal" ou o id de weekly_list_agendas. Omitido: todas.') },
  async ({ agendaId }) => asText(await call(agendaId ? `/tasks?agenda=${encodeURIComponent(agendaId)}` : '/tasks')),
);

server.tool(
  'weekly_list_agendas',
  'Lista as agendas da pessoa: a Pessoal ("personal") e as compartilhadas de que ela participa, com o papel dela (VIEW só vê; PARTICIPATE cria e marca; EDIT_ALL edita tudo; ADMIN gerencia). Chame antes de criar itens ou metas. Convidar gente e mudar permissões só se faz no app.',
  {},
  async () => asText(await call('/tasks/agendas')),
);

/* ─── 3. criar ────────────────────────────────────────────────────────────── */

server.tool(
  'weekly_create_item',
  'Cria uma rotina (recorrente) ou um evento (data única). Para cadastro em massa, chame uma vez por item. Cada recorrência exige os campos que usa — a API recusa e diz qual falta.',
  {
    title: z.string(),
    type: z.enum(['RECURRING', 'SCHEDULED']).describe('RECURRING = rotina que repete. SCHEDULED = evento com data.'),
    startTime: z.string().describe('HH:MM. Use 00:00 quando a hora não importa.'),
    endTime: z.string().optional().describe('HH:MM.'),
    date: z.string().optional().describe('YYYY-MM-DD. Obrigatório em SCHEDULED; em RECURRING é a data de início.'),
    endDate: z.string().optional().describe('YYYY-MM-DD, para evento de vários dias.'),
    recurrenceType: z.enum(['weekly', 'biweekly', 'monthly_date', 'monthly_weekday', 'yearly']).optional(),
    weekdays: z.array(z.number().min(0).max(6)).optional().describe('0=domingo … 6=sábado. Para weekly e biweekly.'),
    biweeklyAnchor: z.string().optional().describe('YYYY-MM-DD de uma segunda-feira de referência, para biweekly.'),
    monthlyDay: z.number().optional().describe('Dia do mês, para monthly_date e yearly.'),
    monthlyWeekday: z.number().optional().describe('0–6, para monthly_weekday.'),
    monthlyWeek: z.number().optional().describe('1 a 5, ou -1 para a última do mês.'),
    yearlyMonth: z.number().optional().describe('1–12, para yearly.'),
    categoryId: z.string().optional(),
    notes: z.string().optional(),
    important: z.boolean().optional(),
    reminder: z.boolean().optional(),
    reminderMin: z.number().optional().describe('Minutos antes. 1440 ou mais vira lembrete do dia.'),
    agendaIds: z.array(z.string()).optional().describe('OBRIGATÓRIO: em quais agendas o item vai — ids de weekly_list_agendas, "personal" para a Pessoal. Pode ser mais de uma (é um item só, que aparece em todas). Se a pessoa não disse, PERGUNTE: sem isto nada é criado.'),
  },
  async ({ agendaIds, ...input }) => {
    if (!agendaIds || agendaIds.length === 0) {
      return asText({
        erro: 'Nada foi criado: falta saber em quais agendas o item vai.',
        façaAgora: 'Chame weekly_list_agendas, pergunte à pessoa em quais agendas (pode ser mais de uma) e chame de novo com agendaIds.',
        agendas: await call('/tasks/agendas'),
      });
    }
    return asText(await call('/tasks', { method: 'POST', body: JSON.stringify({ ...input, ...lugares(agendaIds) }) }));
  },
);

/* ─── 4. editar ───────────────────────────────────────────────────────────── */

server.tool(
  'weekly_update_item',
  'Edita um item que já existe. Manda só os campos que mudam.',
  {
    id: z.string(),
    patch: z.record(z.unknown()).describe('Os campos a mudar, com os mesmos nomes de weekly_create_item.'),
    agendaIds: z.array(z.string()).optional().describe('Muda as agendas do item (ids, "personal" para a Pessoal). Omitido: não mexe.'),
  },
  async ({ id, patch, agendaIds }) => asText(await call(`/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...patch, ...(agendaIds ? lugares(agendaIds) : {}) }),
  })),
);

/* ─── 5. marcar ───────────────────────────────────────────────────────────── */

server.tool(
  'weekly_mark',
  'Marca uma ocorrência como feita, não feita ou pulada. "Pulada" é diferente de "não feita": ela sai do dia e não conta contra o progresso.',
  {
    taskId: z.string(),
    date: z.string().describe('YYYY-MM-DD — o dia da ocorrência, não a data do item.'),
    done: z.boolean().optional(),
    skipped: z.boolean().optional(),
  },
  async ({ taskId, date, done, skipped }) => asText(
    await call('/completions', {
      method: 'PUT',
      body: JSON.stringify({ taskId, date, done: done ?? false, skipped: skipped ?? false }),
    }),
  ),
);

/* ─── 7. apagar ───────────────────────────────────────────────────────────── */

server.tool(
  'weekly_delete_item',
  'Apaga um item. Por padrão (scope "forward") é um soft delete: o item some da semana a partir de hoje (ou da data dada) e o histórico anterior fica. Com scope "one", só a ocorrência de UM dia some da Semana (para só pular, sem sumir, use weekly_mark com skipped). Não existe apagar de vez por aqui.',
  {
    id: z.string(),
    scope: z.enum(['one', 'forward']).optional().describe('"forward" (padrão): deste dia em diante. "one": só o dia de `date`.'),
    date: z.string().optional().describe('YYYY-MM-DD. Obrigatório em "one"; em "forward", o dia de corte (padrão: hoje).'),
  },
  async ({ id, scope, date }) => {
    const qs = new URLSearchParams({ scope: scope ?? 'forward' });
    if (date) qs.set('date', date);
    return asText(await call(`/tasks/${id}?${qs}`, { method: 'DELETE' }));
  },
);

/* ─── 6. categorias ───────────────────────────────────────────────────────── */

server.tool(
  'weekly_list_categories',
  'Lista as categorias, com id e cor. Chame antes de criar itens em massa: `categoryId` precisa de um id que exista.',
  {},
  async () => asText(await call('/categories')),
);

/* ─── 7. categorias, metas, anotação, etapas e dia extra ──────────────────── */

server.tool(
  'weekly_create_category',
  'Cria uma categoria (nome + cor hex, ex.: #5B46E5). Se a pessoa não disse a cor, escolha uma que combine e diga qual foi.',
  { name: z.string().describe('Até 40 caracteres.'), color: z.string().describe('Hex de 3 ou 6 dígitos.') },
  async (input) => asText(await call('/categories', { method: 'POST', body: JSON.stringify(input) })),
);

server.tool(
  'weekly_update_category',
  'Renomeia uma categoria ou troca a cor. Manda só o que muda. Apagar categoria só pelo app.',
  { id: z.string(), name: z.string().optional(), color: z.string().optional() },
  async ({ id, ...patch }) => asText(await call(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })),
);

server.tool(
  'weekly_list_goals',
  'Lista as metas da semana (Pessoal e agendas compartilhadas), com o contador e se já foi batida.',
  { weekStart: z.string().describe('YYYY-MM-DD, um dia da semana a olhar.'), agendaId: z.string().optional().describe('"personal" ou id de agenda. Omitido: todas.') },
  async ({ weekStart, agendaId }) => asText(await call(`/goals?weekStart=${encodeURIComponent(weekStart)}${agendaId ? `&agenda=${encodeURIComponent(agendaId)}` : ''}`)),
);

server.tool(
  'weekly_create_goal',
  'Cria uma meta semanal ("academia 3x"). Sem weekStart vale toda semana; com weekStart, só aquela.',
  {
    title: z.string(),
    target: z.number().describe('1 a 99.'),
    weekStart: z.string().optional(),
    categoryId: z.string().optional(),
    agendaId: z.string().optional().describe('Meta de uma agenda compartilhada (id de weekly_list_agendas): contador único, sem categoria. Omitido ou "personal": Pessoal.'),
  },
  async (input) => asText(await call('/goals', {
    method: 'POST',
    body: JSON.stringify({ ...input, agendaId: input.agendaId === 'personal' ? undefined : input.agendaId }),
  })),
);

server.tool(
  'weekly_update_goal',
  'Edita título, alvo ou categoria de uma meta. Manda só o que muda. Apagar meta só pelo app.',
  { id: z.string(), title: z.string().optional(), target: z.number().optional(), categoryId: z.string().nullable().optional() },
  async ({ id, ...patch }) => asText(await call(`/goals/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })),
);

server.tool(
  'weekly_set_goal_progress',
  'Define quantas vezes a meta foi cumprida na semana (o número final).',
  { id: z.string(), count: z.number(), weekStart: z.string().describe('YYYY-MM-DD, um dia da semana.') },
  async ({ id, count, weekStart }) => asText(
    await call(`/goals/${id}/progress`, { method: 'PUT', body: JSON.stringify({ weekStart, count }) }),
  ),
);

server.tool(
  'weekly_get_note',
  'Lê a anotação de um dia. Chame antes de weekly_set_note para não apagar o que já estava escrito.',
  { date: z.string().describe('YYYY-MM-DD.') },
  async ({ date }) => asText(await call(`/notes?date=${encodeURIComponent(date)}`)),
);

server.tool(
  'weekly_set_note',
  'Grava a anotação de um dia, SUBSTITUINDO o texto inteiro daquele dia. Até 10.000 caracteres.',
  { date: z.string().describe('YYYY-MM-DD.'), content: z.string() },
  async (input) => asText(await call('/notes', { method: 'PUT', body: JSON.stringify(input) })),
);

server.tool(
  'weekly_mark_step',
  'Marca ou desmarca UMA etapa do checklist de um item, num dia.',
  { taskId: z.string(), stepId: z.string(), date: z.string(), done: z.boolean() },
  async ({ taskId, stepId, date, done }) => asText(
    await call(`/tasks/${taskId}/steps/${stepId}/completion`, { method: 'PUT', body: JSON.stringify({ date, done }) }),
  ),
);

server.tool(
  'weekly_add_extra_day',
  'Faz uma rotina também cair em UM dia avulso, fora dos dias em que repete.',
  { taskId: z.string(), date: z.string().describe('YYYY-MM-DD.') },
  async ({ taskId, date }) => asText(
    await call(`/tasks/${taskId}/extra-days`, { method: 'POST', body: JSON.stringify({ date }) }),
  ),
);

await server.connect(new StdioServerTransport());
