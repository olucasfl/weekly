/**
 * Fábrica única de query keys (ideia E1 do plano).
 *
 * Antes cada tela inventava a sua: `/tasks?type=recurring` vivia como `['tasks']` na aba
 * Rotinas e como `['tasks','recurring']` na Semana — duas entradas de cache, dois
 * requests, e invalidar uma não mexia na outra. Era a origem do bug "editar evento em
 * /eventos não atualiza a Semana".
 *
 * Regra: **nenhum `queryKey` literal no app.** Toda chave sai daqui.
 *
 * Hierarquia: a chave de um recurso sempre começa pelo nome dele, então
 * `invalidateQueries({ queryKey: qk.tasks.all })` alcança todas as variações de `/tasks`
 * sem precisar listar cada uma.
 */

export type TaskScope = 'all' | 'recurring' | 'scheduled';

export const qk = {
  /** Ocorrências da semana — `GET /week?start=` e `GET /week?from=&to=`. */
  week: {
    all: ['week'] as const,
    /** Uma semana de 7 dias. */
    one: (weekStart: string, agenda = 'all') => ['week', 'week', weekStart, agenda] as const,
    /** Uma faixa arbitrária de dias (o mês do MonthView em 1 request — ideia B1). */
    range: (from: string, to: string, agenda = 'all') => ['week', 'range', from, to, agenda] as const,
  },

  /** Rotinas e eventos — `GET /tasks?type=`. */
  tasks: {
    all: ['tasks'] as const,
    list: (scope: TaskScope = 'all', includeDeleted = false, agenda = 'all') =>
      ['tasks', 'list', scope, includeDeleted, agenda] as const,
    one: (id: string) => ['tasks', 'one', id] as const,
  },

  categories: {
    all: ['categories'] as const,
    list: () => ['categories', 'list'] as const,
  },

  goals: {
    all: ['goals'] as const,
    list: (weekStart: string, agenda = 'all') => ['goals', 'list', weekStart, agenda] as const,
    summary: (weekStart: string) => ['goals', 'summary', weekStart] as const,
  },

  /** As integrações da Etapa 4. Uma chave só: a lista inteira vem num request. */
  integrations: {
    all: ['integrations'] as const,
    places: ['integrations','holiday-places'] as const,
    cities: (uf: string) => ['integrations','holiday-cities',uf] as const,
  },

  dashboard: {
    all: ['dashboard'] as const,
    one: (weekStart: string) => ['dashboard', 'one', weekStart] as const,
    /** F7: o ano de uma rotina. Sob `dashboard` para marcar feito invalidar junto. */
    item: (taskId: string) => ['dashboard', 'item', taskId] as const,
  },

  agendas: {
    all: ['agendas'] as const,
    list: () => ['agendas', 'list'] as const,
    one: (id: string) => ['agendas', 'one', id] as const,
    members: (id: string) => ['agendas', 'members', id] as const,
    invite: (id: string) => ['agendas', 'invite', id] as const,
    log: (id: string, tipo: string) => ['agendas', 'log', id, tipo] as const,
    preview: (code: string) => ['agendas', 'preview', code] as const,
  },

  notes: {
    all: ['notes'] as const,
    one: (date: string) => ['notes', 'one', date] as const,
  },

  profile: {
    all: ['profile'] as const,
    me: () => ['profile', 'me'] as const,
  },

  push: {
    all: ['push'] as const,
    publicKey: () => ['push', 'public-key'] as const,
  },

  studyTimer: {
    all: ['study-timer'] as const,
    session: () => ['study-timer', 'session'] as const,
    history: (page: number) => ['study-timer', 'history', page] as const,
  },
} as const;

/**
 * Os conjuntos que mudam juntos.
 *
 * Marcar uma ocorrência como feita move a semana, o progresso e as metas daquela semana —
 * invalidar os três à mão em cada tela foi como os bugs de cache nasceram. Aqui a relação
 * fica escrita num lugar só.
 */
export const invalidationGroups = {
  /** Uma ocorrência mudou de estado (feito / pulado / etapa de checklist). */
  occurrenceChanged: (weekStart: string) => [
    qk.week.all,
    qk.dashboard.one(weekStart),
    qk.goals.list(weekStart),
  ],
  /** Uma rotina ou evento foi criado, editado ou apagado. */
  itemChanged: () => [
    qk.tasks.all,
    qk.week.all,
    qk.dashboard.all,
  ],
  /** Uma categoria foi criada, editada ou apagada (a cor aparece em item e meta). */
  categoryChanged: () => [
    qk.categories.all,
    qk.tasks.all,
    qk.week.all,
    qk.goals.all,
    qk.dashboard.all,
  ],
  /**
   * Uma integração mudou (Etapa 4).
   *
   * Ligar os feriados cria Tasks de verdade, então a semana, a lista de itens, as
   * categorias e o progresso todos mudam junto — e não só a lista de integrações.
   */
  integrationChanged: () => [
    qk.integrations.all,
    qk.tasks.all,
    qk.week.all,
    qk.categories.all,
    qk.dashboard.all,
  ],
  /** Uma meta mudou. */
  goalChanged: (weekStart: string) => [
    qk.goals.list(weekStart),
    qk.goals.summary(weekStart),
    qk.dashboard.one(weekStart),
  ],
} as const;
