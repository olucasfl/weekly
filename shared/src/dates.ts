/**
 * Datas do Weekly — a fonte única de verdade de "hoje" e "início da semana".
 *
 * A convenção do projeto é que data trafega como string ISO `YYYY-MM-DD` **local**,
 * nunca UTC. `new Date().toISOString()` é sempre UTC e, no Brasil (UTC−3), depois das
 * 21h já devolve amanhã — foi a origem de uma família de bugs (âncora quinzenal com um
 * dia de erro, soft-delete escondendo a ocorrência de hoje, validação recusando evento
 * para amanhã de manhã). Ver `docs/refatoracao-2026.md` §1.6.
 *
 * Regra: nenhum arquivo do `api/` ou do `web/` chama `toISOString()` para obter uma data.
 * Chama uma destas funções.
 *
 * ⚠️ `shared/src/recurrence.ts` continua byte-idêntico: este módulo só serve para que
 * `today` chegue sempre explícito e correto na entrada do motor.
 */

/** Data LOCAL no formato `YYYY-MM-DD`. Nunca usa UTC. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Hoje, em data local `YYYY-MM-DD`. Substitui todo `new Date().toISOString().slice(0,10)`. */
export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

/**
 * `Date` ao MEIO-DIA local da data informada.
 *
 * Meio-dia e não meia-noite de propósito: aritmética de dias com meia-noite local
 * atravessa o horário de verão e cai no dia anterior. Com 12:00 sobra folga de 12h.
 */
export function parseISODate(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

/** Soma `n` dias (pode ser negativo) a uma data ISO e devolve ISO. */
export function addDaysISO(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Dia da semana da data ISO: 0 = domingo … 6 = sábado. */
export function weekdayOfISO(iso: string): number {
  return parseISODate(iso).getDay();
}

/** Segunda-feira da semana que contém a data ISO. */
export function mondayOfISO(iso: string): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
}

/** Domingo da semana que contém a data ISO. */
export function sundayOfISO(iso: string): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() - d.getDay());
  return toISODate(d);
}

/**
 * Início da semana de `iso` respeitando a preferência.
 *
 * `startsSunday` é a preferência do usuário (no `web/` vem do localStorage; no `api/`
 * é sempre `false`, porque o banco guarda `GoalProgress.weekStart` sempre na segunda —
 * ver `normalizeWeekStartForStorage`).
 */
export function weekStartISO(iso: string, startsSunday = false): string {
  return startsSunday ? sundayOfISO(iso) : mondayOfISO(iso);
}

/**
 * Chave de armazenamento da semana para uma **data de ocorrência**.
 *
 * `GoalProgress` é gravado por semana, e a chave é sempre a segunda-feira. Isto é só o
 * nome explícito dessa regra — ela já existia espalhada como `mondayOfDate(date)`.
 */
export function storageWeekOfDate(iso: string): string {
  return mondayOfISO(iso);
}

/**
 * Chave de armazenamento da semana para um **início de semana exibido**, que pode ser
 * domingo se a pessoa ligou a preferência.
 *
 * Correção do bug nº 2 da §1.5. O front pedia `/goals?weekStart=<domingo>` e o backend
 * gravava o progresso em `mondayOfDate(<data da ocorrência>)`: chaves diferentes, barra
 * de meta que nunca andava.
 *
 * A regra é o **ponto médio**: a semana exibida que começa no domingo 6 cobre 6 dos seus
 * 7 dias na semana-segunda do dia 7, então é essa a semana dela. Somar 3 dias e pegar a
 * segunda resolve os dois casos sem `if` — para uma semana que já começa na segunda, o
 * meio é a quinta e a segunda volta a ser ela mesma.
 */
export function storageWeekOfWeekStart(weekStart: string): string {
  return mondayOfISO(addDaysISO(weekStart, 3));
}

/** Os 7 dias da semana que começa em `weekStart`, em ISO. */
export function weekDaysISO(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
}

/** Último dia (inclusive) da semana que começa em `weekStart`. */
export function weekEndISO(weekStart: string): string {
  return addDaysISO(weekStart, 6);
}

/** `true` se `iso` está entre `from` e `to`, inclusive nas pontas. Comparação de string basta em ISO. */
export function isWithin(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to;
}

/** Primeiro dia do mês `YYYY-MM`. */
export function monthStartISO(ym: string): string {
  return `${ym}-01`;
}

/** Último dia do mês `YYYY-MM`. */
export function monthEndISO(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return toISODate(new Date(y, m, 0));
}

/** `YYYY-MM` da data ISO. */
export function monthOfISO(iso: string): string {
  return iso.slice(0, 7);
}

/** Soma `n` meses a `YYYY-MM`. */
export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Valida o formato `YYYY-MM-DD` e se a data existe de verdade (rejeita `2026-02-30`). */
export function isValidISODate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  const last = new Date(y, m, 0).getDate();
  return d >= 1 && d <= last;
}

/** Diferença em dias inteiros entre duas datas ISO (`b - a`). */
export function diffDays(a: string, b: string): number {
  const ms = parseISODate(b).getTime() - parseISODate(a).getTime();
  return Math.round(ms / 86_400_000);
}
