#!/usr/bin/env node
/**
 * Servidor MCP do Weekly (I7).
 *
 * Roda **na máquina do usuário**, por stdio, e fala com a API do Weekly por HTTP
 * com um token de serviço — o mesmo que a tela Perfil → Integrações gera. Não é
 * um agente e não vigia nada: só responde enquanto alguém conversa com o Claude.
 *
 * São seis tools de propósito. Expor a API inteira daria uma superfície que
 * ninguém testa e que precisa ser mantida em dois lugares; estas seis cobrem o que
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
    'Gere um em Perfil → Integrações → Conversar com o Claude.\n',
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

const server = new McpServer({ name: 'weekly', version: '1.0.0' });

/* ─── 1. a semana ─────────────────────────────────────────────────────────── */

server.tool(
  'weekly_get_week',
  'Lê as ocorrências de uma semana (ou de uma faixa de datas) com o estado de cada uma: feito, pulado, etapas. É daqui que se responde "o que tenho hoje?" e "por que esta rotina não apareceu?".',
  {
    weekStart: z.string().describe('Primeiro dia da faixa, YYYY-MM-DD. Segunda ou domingo, conforme a preferência do usuário.'),
    to: z.string().optional().describe('Último dia da faixa, YYYY-MM-DD. Sem ele, são 7 dias.'),
  },
  async ({ weekStart, to }) => {
    const qs = new URLSearchParams({ weekStart });
    if (to) qs.set('to', to);
    return asText(await call(`/week?${qs}`));
  },
);

/* ─── 2. a lista de itens ─────────────────────────────────────────────────── */

server.tool(
  'weekly_list_items',
  'Lista as rotinas e eventos cadastrados, com a regra de recorrência de cada um. Diferente de weekly_get_week: aqui são os ITENS (a regra), lá são as OCORRÊNCIAS (os dias em que ela cai).',
  {},
  async () => asText(await call('/tasks')),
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
  },
  async (input) => asText(await call('/tasks', { method: 'POST', body: JSON.stringify(input) })),
);

/* ─── 4. editar ───────────────────────────────────────────────────────────── */

server.tool(
  'weekly_update_item',
  'Edita um item que já existe. Manda só os campos que mudam.',
  {
    id: z.string(),
    patch: z.record(z.unknown()).describe('Os campos a mudar, com os mesmos nomes de weekly_create_item.'),
  },
  async ({ id, patch }) => asText(await call(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) })),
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

await server.connect(new StdioServerTransport());
