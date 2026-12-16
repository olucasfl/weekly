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
import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { isoDate } from '../../lib/routes.js';
import { zodMessage } from '../../lib/zodError.js';
import { taskInputSchema, taskPatchSchema } from '../tasks/tasks.routes.js';
import { resolveToken } from './integrations.service.js';
import { loadWeek } from '../week/week.service.js';
import { listAgendas } from '../agendas/agendas.service.js';
import { createTask, deleteTask, listTasks, updateTask } from '../tasks/tasks.service.js';
import {
  assertOwnCategory, createCategory, deleteCategory, listCategories, updateCategory,
} from '../categories/categories.service.js';
import { categoryBody } from '../categories/categories.routes.js';
import {
  createGoal, listGoals, updateGoal, updateGoalProgress,
} from '../goals/goals.service.js';
import { goalBody } from '../goals/goals.routes.js';
import { getNote, upsertNote } from '../notes/notes.service.js';
import { prisma } from '../../lib/prisma.js';
import {
  markCompletion, skipOccurrence, toggleStepCompletion,
} from '../completions/completions.service.js';
import { addExtraOccurrence } from '../tasks/tasks.service.js';
import { diffDays, todayISO, weekStartISO, weekEndISO } from '../../../../shared/src/dates.js';

/** Toda tool devolve texto; o modelo lê JSON melhor do que prosa. */
function asText(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

/**
 * Recusa de escrita no escopo `read`.
 *
 * A trava é aqui, no servidor, e não na descrição da tool: o modelo não é a
 * autoridade sobre o que ele pode fazer. Com "só ler" ligado, a tool existe no
 * catálogo e responde que não — em vez de sumir — para o Claude saber explicar
 * à pessoa por que não fez, em vez de inventar que fez.
 */
const RECUSA = asText({
  erro: 'Este acesso é só de leitura. Para criar ou alterar, mude a integração para "Ler e escrever" na tela de Integrações do Weekly.',
});

/**
 * O que `weekly_update_item` aceita no patch.
 *
 * Antes era `z.record(z.unknown())`: qualquer coisa entrava, uma data malformada
 * em `pausedUntil` era gravada, e um campo que o `updateTask` não lê (como
 * `deletedAt`) era ignorado em silêncio — o modelo achava que tinha funcionado.
 * Agora o formato é conferido (as mesmas regras de `PATCH /tasks/:id`) e campo
 * desconhecido volta como erro, que o modelo lê e corrige.
 */
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = z.string().regex(HH_MM, 'Hora deve ser HH:MM');
const PATCH_ITEM = z
  .object({
    title: z.string().min(1),
    type: z.enum(['RECURRING', 'SCHEDULED']),
    weekdays: z.array(z.number().int().min(0).max(6)),
    date: isoDate.nullable(),
    endDate: isoDate.nullable(),
    startTime: hhmm,
    endTime: z.union([hhmm, z.literal('')]).nullable(),
    reminder: z.boolean(),
    reminderMin: z.number().int(),
    categoryId: z.string().nullable(),
    active: z.boolean(),
    notes: z.string().nullable(),
    recurrenceType: z.enum(['weekly', 'biweekly', 'monthly_date', 'monthly_weekday', 'yearly']),
    biweeklyAnchor: isoDate.nullable(),
    monthlyDay: z.number().int().min(1).max(31).nullable(),
    monthlyWeekday: z.number().int().min(0).max(6).nullable(),
    monthlyWeek: z.number().int().nullable(),
    yearlyMonth: z.number().int().min(1).max(12).nullable(),
    important: z.boolean(),
    countdownDays: z.number().int().min(0).max(365).nullable(),
    pausedUntil: isoDate.nullable(),
    steps: z.array(z.object({ id: z.string().optional(), title: z.string().min(1) })),
  })
  .partial()
  .strict();

/**
 * `agendaIds` do MCP: a IA diz em quais agendas o item vai, e `"personal"` é a Pessoal.
 * Traduz para o que o serviço entende. Os ids que não são da pessoa viram 404 lá dentro
 * (`requireCanCreateIn`), então a IA nunca põe item em agenda alheia.
 */
function lugares(agendaIds: string[]) {
  return { inPersonal: agendaIds.includes('personal'), agendaIds: agendaIds.filter((a) => a !== 'personal') };
}

const AGENDA_FILTRO = z.string().optional().describe('Só desta agenda: "personal" ou o id de weekly_list_agendas. Omitido: todas.');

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
function buildServer(userId: string, canWrite: boolean) {
  const server = new McpServer({ name: 'weekly', version: '1.0.0' });

  /* ─── 0. as agendas da pessoa ───────────────────────────────────────────── */

  server.tool(
    'weekly_list_agendas',
    'Lista as agendas da pessoa: a Pessoal ("personal") e as compartilhadas de que ela participa, com o papel dela em cada uma (VIEW só vê; PARTICIPATE cria e marca; EDIT_ALL edita tudo; ADMIN gerencia). Chame antes de criar itens ou metas. Convidar gente e mudar permissões só se faz no app.',
    {},
    async () => {
      const agendas = await listAgendas(userId);
      return asText([
        { id: 'personal', nome: 'Pessoal', papel: 'ADMIN', observacao: 'Só você vê.' },
        ...agendas.map((a) => ({ id: a.id, nome: a.name, papel: a.role, pessoas: a.memberCount })),
      ]);
    },
  );

  /* ─── 1. a semana ───────────────────────────────────────────────────────── */

  server.tool(
    'weekly_get_week',
    'Lê as ocorrências de uma semana (ou faixa de datas) com o estado de cada uma: feito, pulado, etapas. É daqui que se responde "o que tenho hoje?" e "por que esta rotina não apareceu?".',
    {
      weekStart: z.string().optional().describe('Primeiro dia da faixa, YYYY-MM-DD. Omitido: a semana atual.'),
      to: z.string().optional().describe('Último dia da faixa, YYYY-MM-DD. Sem ele, são 7 dias.'),
      agendaId: AGENDA_FILTRO,
    },
    async ({ weekStart, to, agendaId }) => {
      const start = weekStart ?? weekStartISO(todayISO());
      const end = to ?? weekEndISO(start);
      /*
       * O mesmo teto de `GET /week`. Sem ele, uma chamada com `to` no ano 9999
       * faz o motor expandir milhões de dias de uma vez: um pedido derrubava a
       * API para todo mundo. Agora que qualquer pessoa pode ligar o MCP, esta
       * porta precisa ser tão estreita quanto a do app.
       */
      if (!isoDate.safeParse(start).success || !isoDate.safeParse(end).success) {
        return asText({ erro: 'As datas devem estar no formato YYYY-MM-DD.' });
      }
      if (end < start) return asText({ erro: '`to` é anterior a `weekStart`.' });
      if (diffDays(start, end) > 400) return asText({ erro: 'Faixa maior que 400 dias. Peça em partes.' });
      return asText(await loadWeek(userId, start, end, { agenda: agendaId }));
    },
  );

  /* ─── 2. os itens, que são a REGRA e não os dias ─────────────────────────── */

  server.tool(
    'weekly_list_items',
    'Lista as rotinas e eventos cadastrados (da Pessoal e das agendas compartilhadas), com a regra de recorrência de cada um e em quais agendas está (agendas, createdBy). Diferente de weekly_get_week: aqui são os ITENS (a regra), lá são as OCORRÊNCIAS (os dias em que ela cai).',
    { agendaId: AGENDA_FILTRO },
    async ({ agendaId }) => asText(await listTasks(userId, undefined, false, { includeExternal: false, visibility: 'visible', agenda: agendaId })),
  );

  /* ─── 3. categorias ──────────────────────────────────────────────────────── */

  server.tool(
    'weekly_list_categories',
    'Lista as categorias, com id e cor. Chame antes de criar itens em massa: categoryId precisa de um id que exista.',
    {},
    async () => asText(await listCategories(userId)),
  );

  /* ─── 4. criar ───────────────────────────────────────────────────────────── */

  server.tool(
    'weekly_create_item',
    'Cria uma rotina (recorrente) ou um evento (data única). ANTES de criar, se a pessoa não disse a categoria, chame weekly_list_categories e PERGUNTE qual ela quer (ou se prefere nenhuma) — um item sem categoria some no meio dos outros na tela da semana. Para cadastro em massa, pergunte uma vez e aplique a todos. Cada recorrência exige os campos que usa — a API recusa e diz em português qual falta.',
    {
      title: z.string(),
      type: z.enum(['RECURRING', 'SCHEDULED']).describe('RECURRING = rotina que repete. SCHEDULED = evento com data.'),
      startTime: z.string().describe('HH:MM. Use 00:00 quando a hora não importa.'),
      endTime: z.string().optional(),
      date: z.string().optional().describe('YYYY-MM-DD. Obrigatório em SCHEDULED; em RECURRING é a data de início.'),
      endDate: z.string().optional(),
      recurrenceType: z.enum(['weekly', 'biweekly', 'monthly_date', 'monthly_weekday', 'yearly']).optional(),
      weekdays: z.array(z.number().min(0).max(6)).optional().describe('0=domingo … 6=sábado. Para weekly e biweekly.'),
      biweeklyAnchor: z.string().optional().describe('YYYY-MM-DD de uma segunda de referência, para biweekly.'),
      monthlyDay: z.number().optional(),
      monthlyWeekday: z.number().optional(),
      monthlyWeek: z.number().optional().describe('1 a 5, ou -1 para a última do mês.'),
      yearlyMonth: z.number().optional(),
      categoryId: z.string().optional(),
      notes: z.string().optional(),
      important: z.boolean().optional(),
      agendaIds: z.array(z.string()).describe('OBRIGATÓRIO: em quais agendas o item vai — ids de weekly_list_agendas, "personal" para a Pessoal. Pode ser mais de uma (é um item só, que aparece em todas). Se a pessoa não disse, PERGUNTE: sem isto nada é criado.').optional(),
    },
    async (input) => {
      if (!canWrite) return RECUSA;
      if (!input.agendaIds || input.agendaIds.length === 0) {
        const agendas = await listAgendas(userId);
        return asText({
          erro: 'Nada foi criado: falta saber em quais agendas o item vai.',
          façaAgora: 'Pergunte à pessoa em quais agendas (ela pode escolher mais de uma) e chame de novo com agendaIds.',
          agendas: [{ id: 'personal', nome: 'Pessoal' }, ...agendas.map((a) => ({ id: a.id, nome: a.name, papel: a.role }))],
        });
      }
      // As mesmas regras de `POST /tasks`: formato de data e hora, tamanho do
      // título e a coerência da recorrência (mensal precisa do dia do mês etc.).
      // Sem isto o MCP aceitava o que o app recusa, e uma rotina mensal sem dia
      // era salva e nunca aparecia.
      const { agendaIds, ...resto } = input;
      const valido = taskInputSchema.safeParse(resto);
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const criado = await createTask(userId, { ...(valido.data as any), ...lugares(agendaIds) }, { via: 'mcp' });

      /*
       * O item é criado ANTES de cobrar o que falta, e não depois de perguntar.
       *
       * Uma ferramenta MCP não tem como pausar e esperar resposta: ou ela faz, ou
       * ela recusa. Recusar por falta de categoria faria o pedido simples — "anota
       * aí reunião às 15h" — virar duas idas e vindas, e a pessoa perderia o item
       * se a conversa acabasse ali. Então grava primeiro (nada se perde) e devolve
       * o que ficou em aberto, com os ids prontos para o ajuste.
       *
       * A descrição da ferramenta ainda pede para perguntar antes. Isto é a rede:
       * descrição é sugestão, e um cliente que a ignore ao menos cai aqui.
       */
      if (!input.categoryId) {
        const categorias = await listCategories(userId);
        if (categorias.length > 0) {
          return asText({
            criado,
            emAberto: {
              aviso: 'O item foi criado SEM categoria.',
              categorias: categorias.map((c) => ({ id: c.id, nome: c.name })),
              façaAgora:
                'Pergunte à pessoa qual categoria ela quer (ou se prefere deixar sem) '
                + 'e, com a resposta, chame weekly_update_item com { categoryId }. '
                + 'Se ela quiser uma que não está na lista, diga que dá para criar '
                + 'na tela da semana do Weekly.',
            },
          });
        }
      }
      return asText(criado);
    },
  );

  /* ─── 5. editar ──────────────────────────────────────────────────────────── */

  server.tool(
    'weekly_update_item',
    'Edita um item que já existe. Manda só os campos que mudam, com os mesmos nomes de weekly_create_item. '
    + 'Também aceita: active (false esconde o item), pausedUntil (YYYY-MM-DD: as ocorrências de hoje até essa data somem e voltam sozinhas no dia seguinte, o passado fica; null retoma na hora), '
    + 'categoryId (id de weekly_list_categories, ou null para tirar), reminder, reminderMin, countdownDays e steps. '
    + 'Campo que não está nessa lista é recusado com erro — não é ignorado. Para apagar, use weekly_delete_item.',
    {
      id: z.string(),
      patch: PATCH_ITEM,
      agendaIds: z.array(z.string()).optional().describe('Muda as agendas do item (ids, "personal" para a Pessoal). Omitido: não mexe.'),
    },
    async ({ id, patch, agendaIds }) => {
      if (!canWrite) return RECUSA;
      const valido = taskPatchSchema.safeParse(patch);
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return asText(await updateTask(userId, id, { ...(valido.data as any), ...(agendaIds ? lugares(agendaIds) : {}) }, { via: 'mcp' }));
    },
  );

  /* ─── 6. marcar ──────────────────────────────────────────────────────────── */

  server.tool(
    'weekly_mark',
    'Marca uma ocorrência como feita, não feita ou pulada. "Pulada" é diferente de "não feita": ela continua aparecendo no dia, com um sinal, e não conta contra o progresso.',
    {
      taskId: z.string(),
      date: z.string().describe('YYYY-MM-DD — o dia da ocorrência, não a data do item.'),
      done: z.boolean().optional(),
      skipped: z.boolean().optional(),
    },
    async ({ taskId, date, done, skipped }) => {
      if (!canWrite) return RECUSA;
      if (!isoDate.safeParse(date).success) return asText({ erro: 'date deve estar no formato YYYY-MM-DD.' });
      if (skipped !== undefined) return asText(await skipOccurrence(userId, taskId, date, skipped, { via: 'mcp' }));
      return asText(await markCompletion(userId, taskId, date, done ?? false, { via: 'mcp' }));
    },
  );

  /* ─── 7. apagar ──────────────────────────────────────────────────────────── */

  server.tool(
    'weekly_delete_item',
    'Apaga um item. Por padrão (scope "forward") é um soft delete: o item some da semana a partir de hoje (ou da data dada) e o histórico anterior fica. Com scope "one", só a ocorrência de UM dia some da Semana (para só pular, sem sumir, use weekly_mark com skipped). Não existe apagar de vez por aqui — o que se quer desfazer pode ser recuperado.',
    {
      id: z.string(),
      scope: z.enum(['one', 'forward']).optional().describe('"forward" (padrão): deste dia em diante. "one": só o dia de `date`.'),
      date: z.string().optional().describe('YYYY-MM-DD. Obrigatório em "one"; em "forward", o dia de corte (padrão: hoje).'),
    },
    async ({ id, scope, date }) => {
      if (!canWrite) return RECUSA;
      return asText(await deleteTask(userId, id, scope ?? 'forward', date, { via: 'mcp' }));
    },
  );

  /* ─── 8. categorias: criar, renomear, apagar as que não são usadas ───────── */

  /*
   * Tetos para o que a IA cria sozinha. Ninguém organiza a vida em mais de 50
   * categorias nem em mais de 100 metas; passar disso é laço descontrolado, e
   * cada linha é do mesmo Postgres que atende todo mundo.
   */
  const MAX_CATEGORIAS = 50;
  const MAX_METAS = 100;

  /** Nome repetido (sem ligar para maiúscula) é erro de frase, não 500 do banco. */
  async function nomeEmUso(name: string, exceptId?: string) {
    const outra = await prisma.category.findFirst({
      where: { userId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
      select: { id: true },
    });
    return !!outra;
  }

  server.tool(
    'weekly_create_category',
    'Cria uma categoria (nome + cor hex, ex.: #5B46E5). Se a pessoa não disse a cor, escolha uma que combine com o nome e diga qual foi. Nome repetido é recusado. Máximo de 50 categorias.',
    {
      name: z.string().describe('Até 40 caracteres.'),
      color: z.string().describe('Hex de 3 ou 6 dígitos, como #5B46E5.'),
    },
    async (input) => {
      if (!canWrite) return RECUSA;
      const valido = categoryBody.safeParse(input);
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      if ((await prisma.category.count({ where: { userId } })) >= MAX_CATEGORIAS) {
        return asText({ erro: `Limite de ${MAX_CATEGORIAS} categorias. Apague alguma que não use.` });
      }
      if (await nomeEmUso(valido.data.name)) return asText({ erro: 'Já existe uma categoria com esse nome.' });
      return asText(await createCategory(userId, valido.data));
    },
  );

  server.tool(
    'weekly_update_category',
    'Renomeia uma categoria ou troca a cor. Manda só o que muda. Os itens e metas dela continuam nela.',
    {
      id: z.string(),
      name: z.string().optional(),
      color: z.string().optional(),
    },
    async ({ id, ...patch }) => {
      if (!canWrite) return RECUSA;
      const valido = categoryBody.partial().safeParse(patch);
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      if (valido.data.name && await nomeEmUso(valido.data.name, id)) {
        return asText({ erro: 'Já existe uma categoria com esse nome.' });
      }
      return asText(await updateCategory(userId, id, valido.data));
    },
  );

  server.tool(
    'weekly_delete_category',
    'Apaga uma categoria que NÃO está em uso. Se ainda houver rotina, evento ou meta nela, é recusado e volta a lista do que usa: mude esses itens de categoria com weekly_update_item (categoryId) e tente de novo. É de propósito — apagar uma categoria em uso tiraria os itens dela do agrupamento e não dá para desfazer.',
    { id: z.string() },
    async ({ id }) => {
      if (!canWrite) return RECUSA;
      await assertOwnCategory(userId, id);
      const [itens, metas] = await Promise.all([
        prisma.task.findMany({ where: { userId, categoryId: id, deletedAt: null }, select: { id: true, title: true }, take: 20 }),
        prisma.goal.findMany({ where: { userId, categoryId: id }, select: { id: true, title: true }, take: 20 }),
      ]);
      if (itens.length > 0 || metas.length > 0) {
        return asText({ erro: 'A categoria ainda está em uso. Mude estes de categoria e tente de novo.', itens, metas });
      }
      return asText(await deleteCategory(userId, id));
    },
  );

  /* ─── 9. metas semanais ──────────────────────────────────────────────────── */

  server.tool(
    'weekly_list_goals',
    'Lista as metas da semana (as de toda semana + as só daquela), da Pessoal e das agendas compartilhadas, com o contador atual e se já foi batida.',
    { weekStart: z.string().optional().describe('YYYY-MM-DD, dia da semana a olhar. Omitido: a semana atual.'), agendaId: AGENDA_FILTRO },
    async ({ weekStart, agendaId }) => {
      const dia = weekStart ?? todayISO();
      if (!isoDate.safeParse(dia).success) return asText({ erro: 'weekStart deve estar no formato YYYY-MM-DD.' });
      return asText(await listGoals(userId, weekStartISO(dia), { agenda: agendaId ?? 'all' }));
    },
  );

  server.tool(
    'weekly_create_goal',
    'Cria uma meta semanal: um contador com alvo ("academia 3x"). Sem weekStart vale TODA semana; com weekStart vale só aquela semana. Com categoryId, riscar um item dessa categoria na Semana conta +1 sozinho — pergunte a categoria se a pessoa não disse (weekly_list_categories). Máximo de 100 metas.',
    {
      title: z.string().describe('Até 80 caracteres.'),
      target: z.number().describe('Quantas vezes por semana, 1 a 99.'),
      weekStart: z.string().optional().describe('YYYY-MM-DD. Omitido: meta de toda semana.'),
      categoryId: z.string().optional(),
      agendaId: z.string().optional().describe('Meta de uma agenda compartilhada (id de weekly_list_agendas): contador único, sem categoria. Omitido ou "personal": Pessoal. Pergunte se a pessoa tem agendas compartilhadas e não disse.'),
    },
    async (input) => {
      if (!canWrite) return RECUSA;
      const valido = goalBody.safeParse({ ...input, agendaId: input.agendaId === 'personal' ? undefined : input.agendaId });
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      if ((await prisma.goal.count({ where: { userId } })) >= MAX_METAS) {
        return asText({ erro: `Limite de ${MAX_METAS} metas.` });
      }
      return asText(await createGoal(userId, valido.data, { via: 'mcp' }));
    },
  );

  server.tool(
    'weekly_update_goal',
    'Edita o título, o alvo ou a categoria de uma meta. Manda só o que muda; categoryId null tira da categoria. Para mudar a contagem use weekly_set_goal_progress. Não apaga meta: isso é no app.',
    {
      id: z.string(),
      title: z.string().optional(),
      target: z.number().optional(),
      categoryId: z.string().nullable().optional(),
    },
    async ({ id, ...patch }) => {
      if (!canWrite) return RECUSA;
      const valido = goalBody.pick({ title: true, target: true, categoryId: true }).partial().safeParse(patch);
      if (!valido.success) return asText({ erro: zodMessage(valido.error) });
      return asText(await updateGoal(userId, id, valido.data, { via: 'mcp' }));
    },
  );

  server.tool(
    'weekly_set_goal_progress',
    'Define quantas vezes a meta foi cumprida na semana (o número final, não "mais um"). O valor é limitado ao alvo.',
    {
      id: z.string(),
      count: z.number().describe('Contagem total, 0 ou mais.'),
      weekStart: z.string().optional().describe('YYYY-MM-DD. Omitido: a semana atual.'),
    },
    async ({ id, count, weekStart }) => {
      if (!canWrite) return RECUSA;
      const dia = weekStart ?? todayISO();
      if (!isoDate.safeParse(dia).success) return asText({ erro: 'weekStart deve estar no formato YYYY-MM-DD.' });
      if (!Number.isInteger(count) || count < 0 || count > 999) return asText({ erro: 'count deve ser um inteiro de 0 a 999.' });
      return asText(await updateGoalProgress(userId, id, weekStartISO(dia), count, { via: 'mcp' }));
    },
  );

  /* ─── 10. anotação do dia ────────────────────────────────────────────────── */

  server.tool(
    'weekly_get_note',
    'Lê a anotação de um dia (uma por dia). Chame antes de weekly_set_note para não apagar o que já estava escrito.',
    { date: z.string().optional().describe('YYYY-MM-DD. Omitido: hoje.') },
    async ({ date }) => {
      const dia = date ?? todayISO();
      if (!isoDate.safeParse(dia).success) return asText({ erro: 'date deve estar no formato YYYY-MM-DD.' });
      return asText(await getNote(userId, dia));
    },
  );

  server.tool(
    'weekly_set_note',
    'Grava a anotação de um dia. SUBSTITUI o texto inteiro daquele dia: leia com weekly_get_note e mande o texto completo se a ideia é acrescentar. Texto vazio limpa. Até 10.000 caracteres.',
    {
      content: z.string(),
      date: z.string().optional().describe('YYYY-MM-DD. Omitido: hoje.'),
    },
    async ({ content, date }) => {
      if (!canWrite) return RECUSA;
      const dia = date ?? todayISO();
      if (!isoDate.safeParse(dia).success) return asText({ erro: 'date deve estar no formato YYYY-MM-DD.' });
      if (content.length > 10_000) return asText({ erro: 'A anotação ficou grande demais (máx. 10.000 caracteres).' });
      return asText(await upsertNote(userId, dia, content));
    },
  );

  /* ─── 11. etapas e dia extra ─────────────────────────────────────────────── */

  server.tool(
    'weekly_mark_step',
    'Marca ou desmarca UMA etapa do checklist de um item, num dia. Os ids das etapas vêm em weekly_list_items (steps) e weekly_get_week. Quando todas as etapas ficam feitas, o item do dia também fica.',
    {
      taskId: z.string(),
      stepId: z.string(),
      date: z.string().describe('YYYY-MM-DD — o dia da ocorrência.'),
      done: z.boolean(),
    },
    async ({ taskId, stepId, date, done }) => {
      if (!canWrite) return RECUSA;
      if (!isoDate.safeParse(date).success) return asText({ erro: 'date deve estar no formato YYYY-MM-DD.' });
      try {
        return asText(await toggleStepCompletion(userId, taskId, stepId, date, done));
      } catch (e) {
        return asText({ erro: e instanceof Error ? e.message : 'Não foi possível marcar a etapa.' });
      }
    },
  );

  server.tool(
    'weekly_add_extra_day',
    'Faz uma rotina também cair em UM dia avulso, fora dos dias em que ela repete (ex.: "academia também nesta quinta"). Se aquele dia estava pulado, volta.',
    {
      taskId: z.string(),
      date: z.string().describe('YYYY-MM-DD do dia extra.'),
    },
    async ({ taskId, date }) => {
      if (!canWrite) return RECUSA;
      if (!isoDate.safeParse(date).success) return asText({ erro: 'date deve estar no formato YYYY-MM-DD.' });
      return asText(await addExtraOccurrence(userId, taskId, date));
    },
  );

  return server;
}

/**
 * Tentativas com token errado, por IP, na janela de um minuto.
 *
 * O limite por token (abaixo) não protege o banco de quem manda um token
 * diferente a cada pedido: cada um é um balde novo, e todo pedido vira uma
 * consulta ao Postgres. Os acertos não entram na conta, então uma IA legítima
 * nunca esbarra aqui — só quem fica errando.
 *
 * Em memória, por instância: basta para frear inundação; não é cota de cobrança.
 */
const FALHAS_POR_MINUTO = 30;
const falhas = new Map<string, { n: number; ate: number }>();

function contarFalha(ip: string): boolean {
  const agora = Date.now();
  const atual = falhas.get(ip);
  if (!atual || atual.ate < agora) {
    falhas.set(ip, { n: 1, ate: agora + 60_000 });
    // Varre de vez em quando, senão o mapa cresce com cada IP que já errou.
    if (falhas.size > 5_000) for (const [k, v] of falhas) if (v.ate < agora) falhas.delete(k);
    return false;
  }
  atual.n += 1;
  return atual.n > FALHAS_POR_MINUTO;
}

export async function mcpRemoteRoutes(app: FastifyInstance) {
  app.post('/mcp', {
    config: {
      rateLimit: {
        // 120 chamadas por minuto POR TOKEN. Uma conversa longa não chega perto;
        // um laço descontrolado de uma IA, ou um token vazado, sim. Chave é o
        // hash do cabeçalho — nunca o token em claro — e, sem cabeçalho, o IP.
        max: 120,
        timeWindow: '1 minute',
        keyGenerator: (req: { headers: { authorization?: string }; ip: string }) =>
          `mcp:${crypto.createHash('sha256').update(req.headers.authorization ?? req.ip).digest('hex')}`,
      },
    },
  }, async (request, reply) => {
    const auth = await userFromHeader(request.headers.authorization);

    if (!auth) {
      if (contarFalha(request.ip)) {
        return reply.code(429).send({
          jsonrpc: '2.0',
          error: { code: -32002, message: 'Muitas tentativas. Aguarde um minuto.' },
          id: null,
        });
      }
      // 401 em JSON-RPC, não no formato de erro da API: quem lê isto é um
      // cliente MCP, e o 401 é o que dispara o pedido de credencial dele.
      return reply.code(401).send({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Token ausente ou inválido' },
        id: null,
      });
    }

    const server = buildServer(auth.userId, auth.canWrite);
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
