/** Os tipos que a API devolve. Espelham `api/src/modules/*`. */

export type Category = { id: string; name: string; color: string };

export type TaskStep = { id: string; title: string };

export type Recurrence =
  | 'weekly' | 'biweekly' | 'monthly_date' | 'monthly_weekday' | 'yearly';

/**
 * Uma linha de `Task` cobre **rotina recorrente OU evento pontual** — é o campo `type`
 * que decide. A unificação feita na Etapa 1 é de interface: o banco não muda.
 */
export type Item = {
  id: string;
  title: string;
  type: 'RECURRING' | 'SCHEDULED';
  weekdays: number[];
  date?: string | null;
  endDate?: string | null;
  startTime: string;
  endTime?: string | null;
  reminder: boolean;
  reminderMin: number;
  active: boolean;
  deletedAt?: string | null;
  pausedUntil?: string | null;
  notes?: string | null;
  categoryId?: string | null;
  category?: Category | null;
  recurrenceType: Recurrence;
  biweeklyAnchor?: string | null;
  monthlyDay?: number | null;
  monthlyWeekday?: number | null;
  monthlyWeek?: number | null;
  yearlyMonth?: number | null;
  important: boolean;
  countdownDays?: number | null;
  steps?: TaskStep[];
} & Shared;

/** O que as agendas compartilhadas acrescentam a um item (lista) ou ocorrência (semana). */
export type Shared = {
  createdBy?: { id: string; name: string; isMe?: boolean } | null;
  agendas?: { id: string; name: string; color: string }[];
  inPersonal?: boolean;
  canEdit?: boolean;
  canMark?: boolean;
};

/** O que `GET /week` devolve: a ocorrência já cruzada com o estado do dia. */
export type Occurrence = {
  taskId: string;
  title: string;
  date: string;
  startTime: string;
  endTime?: string | null;
  reminder?: boolean;
  done: boolean;
  type?: 'RECURRING' | 'SCHEDULED';
  categoryId?: string | null;
  category?: Category | null;
  isMultiDay?: boolean;
  multiDayPos?: 'start' | 'middle' | 'end' | null;
  endDate?: string | null;
  notes?: string | null;
  steps?: { id: string; title: string; done: boolean }[];
  /** F8: "pulei" — diferente de "não fiz". Não conta contra o progresso. */
  skipped?: boolean;
  /** I6: feriado e afins — sem lápis, sem lixeira, fora do progresso. */
  readOnly?: boolean;
  externalSource?: string;
  /** Quem concluiu (vale para todos da agenda). */
  doneBy?: { id: string; name: string | null } | null;
} & Shared;

/** Uma integração da Etapa 4, como `GET /integrations` devolve. */
export type Integration = {
  kind: 'ics' | 'widget' | 'mcp' | 'holidays';
  enabled: boolean;
  /** Só vem preenchido para `ics` e `widget`, e no instante em que o MCP é ligado. */
  token: string | null;
  hasToken: boolean;
  lastUsedAt: string | null;
  options: Record<string, unknown>;
};

export type Goal = {
  id: string;
  title: string;
  target: number;
  weekStart: string | null;
  recurring: boolean;
  categoryId: string | null;
  category: Category | null;
  count: number;
  done: boolean;
  /** Meta de agenda compartilhada (contador único). `null` = Pessoal. */
  agenda?: { id: string; name: string; color: string } | null;
  createdBy?: { id: string; name: string; isMe: boolean };
  canMark?: boolean;
  canEdit?: boolean;
};

export type Dashboard = {
  weekStart: string;
  completed: number;
  pending: number;
  total: number;
  percent: number;
  streak: number;
  byCategory: { name: string; color: string; completed: number; total: number }[];
  goals: { total: number; completed: number; percent: number };
};

export type Profile = {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  studyTimerEnabled?: boolean;
  pendingEmail?: string | null;
};

/** O rascunho que o formulário manipula — o que vai no corpo de POST/PATCH /tasks. */
export type ItemDraft = {
  title: string;
  type: 'RECURRING' | 'SCHEDULED';
  recurrenceType: Recurrence;
  weekdays: number[];
  date: string;
  endDate: string | null;
  startTime: string;
  endTime: string;
  categoryId: string | null;
  notes: string;
  steps: { id?: string; title: string }[];
  reminder: boolean;
  reminderMin: number;
  important: boolean;
  countdownDays: number | null;
  active: boolean;
  pausedUntil: string | null;
  biweeklyAnchor: string | null;
  monthlyDay: number | null;
  monthlyWeekday: number | null;
  monthlyWeek: number | null;
  yearlyMonth: number | null;
  /** Onde o item mora: a Pessoal de quem criou e/ou agendas compartilhadas. */
  inPersonal: boolean;
  agendaIds: string[];
  /** O item é meu? (Só o criador decide a Pessoal; categoria e lembrete também são dele.) Não vai no corpo. */
  mine: boolean;
};

/**
 * Um estado brasileiro e os municípios que a biblioteca de feriados conhece.
 *
 * `cidades` é quase sempre vazio: a `date-holidays` tem dados municipais de seis
 * capitais no país inteiro. A tela precisa saber disso para não prometer o que
 * não vai entregar.
 */
export type HolidayPlace = { uf: string; nome: string };

/** `temFeriado: false` = a cidade existe, mas a base não tem feriado dela. */
export type HolidayCity = { id: number; nome: string; temFeriado: boolean };

/* ─── Agendas compartilhadas (spec: docs/agendas-compartilhadas.md) ─────────── */

export type AgendaRole = 'VIEW' | 'PARTICIPATE' | 'EDIT_ALL' | 'ADMIN';

export type AgendaSummary = {
  id: string;
  name: string;
  color: string;
  description: string;
  role: AgendaRole;
  notify: boolean;
  memberCount: number;
};

export type AgendaMember = {
  userId: string;
  name: string;
  /** Só o admin recebe. */
  email?: string;
  role: AgendaRole;
  joinedAt: string;
  isMe: boolean;
};

export type AgendaInvite = { code: string | null; enabled: boolean; expiresAt: string | null };

export type AgendaLogEntry = {
  id: string;
  actorName: string;
  via: 'app' | 'mcp';
  action: string;
  summary: string;
  changes: Record<string, { de: unknown; para: unknown }> | null;
  createdAt: string;
  taskId?: string | null;
  /** O item apagado ainda está apagado — o botão Restaurar só aparece então. */
  restauravel?: boolean;
};

export type InvitePreview = { name: string; color: string; invitedBy: string | null };
