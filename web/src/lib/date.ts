/**
 * Datas no front.
 *
 * A aritmética de datas vive em `@shared/dates` e é a mesma que o backend usa — este
 * arquivo só reexporta o que as telas precisam e acrescenta o que é específico de UI
 * (formatação em pt-BR e a preferência de início de semana, que mora no localStorage).
 *
 * Regra: nenhuma tela chama `new Date().toISOString()`. Ver `docs/refatoracao-2026.md` §1.6.
 */
import {
  addDaysISO, addMonths, diffDays, isValidISODate, isWithin, mondayOfISO, monthEndISO,
  monthOfISO, monthStartISO, parseISODate, sundayOfISO, toISODate, todayISO, weekDaysISO,
  weekEndISO, weekStartISO as weekStartOfISO, weekdayOfISO,
} from '@shared/dates';
import { DAY_NAMES, DAY_NAMES_FULL, MONTH_NAMES, MONTH_NAMES_FULL } from './constants';

export {
  addDaysISO, addMonths, diffDays, isValidISODate, isWithin, mondayOfISO, monthEndISO,
  monthOfISO, monthStartISO, parseISODate, sundayOfISO, toISODate, todayISO, weekDaysISO,
  weekEndISO, weekdayOfISO,
};

/**
 * Data LOCAL `YYYY-MM-DD` de um `Date`. Atalho de `toISODate` com default de hoje, para
 * o punhado de lugares que ainda recebem um `Date` de uma API do navegador.
 */
export function localISO(d: Date = new Date()): string {
  return toISODate(d);
}

const WEEK_STARTS_SUNDAY_KEY = 'weekStartsSunday';

/** `true` se a pessoa escolheu que a semana começa no domingo. */
export function weekStartsSunday(): boolean {
  try {
    return localStorage.getItem(WEEK_STARTS_SUNDAY_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWeekStartsSunday(value: boolean) {
  try {
    localStorage.setItem(WEEK_STARTS_SUNDAY_KEY, value ? '1' : '0');
  } catch { /* modo privado do Safari */ }
}

/**
 * Início da semana que contém `iso`, respeitando a preferência.
 *
 * **Toda** tela usa esta função — era o bug nº 3 da §1.5: o `MonthView` chamava
 * `mondayOf()` direto e ficava desalinhado da lista quando a preferência era domingo.
 */
export function weekStartOf(iso: string = todayISO()): string {
  return weekStartOfISO(iso, weekStartsSunday());
}

/** Os 7 dias da semana que contém `iso`, respeitando a preferência. */
export function weekDaysOf(iso: string = todayISO()): string[] {
  return weekDaysISO(weekStartOf(iso));
}

/** Nomes dos dias da semana na ordem da preferência (`Seg…Dom` ou `Dom…Sáb`). */
export function orderedDayNames(full = false): string[] {
  const names = full ? DAY_NAMES_FULL : DAY_NAMES;   // começam no domingo
  if (weekStartsSunday()) return names;
  return [...names.slice(1), names[0]];
}

/** `0` se a semana começa no domingo, `1` se começa na segunda — o offset da grade. */
export function weekStartWeekday(): 0 | 1 {
  return weekStartsSunday() ? 0 : 1;
}

// ─── formatação ────────────────────────────────────────────────────────────────

/** `10/06` */
export function formatDayMonth(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** `10/06/2026` */
export function formatFull(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** `Qua, 10 de jun` */
export function formatDayLabel(iso: string): string {
  const d = parseISODate(iso);
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} de ${MONTH_NAMES[d.getMonth()].toLowerCase()}`;
}

/** `Quarta, 10 de junho` — o cabeçalho do dia. */
export function formatDayLong(iso: string): string {
  const d = parseISODate(iso);
  return `${DAY_NAMES_FULL[d.getDay()]}, ${d.getDate()} de ${MONTH_NAMES_FULL[d.getMonth()].toLowerCase()}`;
}

/** `Junho de 2026` */
export function formatMonthLong(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES_FULL[m - 1]} de ${y}`;
}

/** `8 – 14 de jun` ou `29 de jun – 5 de jul` quando a semana atravessa o mês. */
export function formatWeekRange(weekStart: string): string {
  const a = parseISODate(weekStart);
  const b = parseISODate(weekEndISO(weekStart));
  const ma = MONTH_NAMES[a.getMonth()].toLowerCase();
  const mb = MONTH_NAMES[b.getMonth()].toLowerCase();
  if (ma === mb) return `${a.getDate()} – ${b.getDate()} de ${ma}`;
  return `${a.getDate()} de ${ma} – ${b.getDate()} de ${mb}`;
}

/**
 * Número ISO-8601 da semana. É o que aparece no título ("Semana 50").
 *
 * Conta sempre pela semana-segunda, independente da preferência: o número da semana é
 * uma convenção de calendário, não uma preferência de exibição.
 *
 * Regra ISO: a semana 1 é a que contém a primeira quinta-feira do ano — equivalentemente,
 * a que contém o dia 4 de janeiro. Então a quinta da semana de `iso` diz em que ano ISO
 * ela está, e a contagem sai da segunda da semana do dia 4 desse ano.
 */
export function isoWeekNumber(iso: string): number {
  const thursdayISO = addDaysISO(mondayOfISO(iso), 3);
  const isoYear = Number(thursdayISO.slice(0, 4));
  const week1Monday = mondayOfISO(`${isoYear}-01-04`);
  return 1 + diffDays(week1Monday, thursdayISO) / 7;
}

/** `hoje`, `amanhã`, `ontem`, ou `em 3 dias` / `há 3 dias`. */
export function relativeDayLabel(iso: string, today: string = todayISO()): string {
  const n = diffDays(today, iso);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  if (n > 1) return `em ${n} dias`;
  return `há ${-n} dias`;
}

/** `07:00` → `7h`; `07:30` → `7h30`. Hora sem minuto não precisa de `:00`. */
export function formatTime(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':');
  const hour = String(Number(h));
  return m === '00' ? `${hour}h` : `${hour}h${m}`;
}

/** `07:00`–`08:30` → `7h – 8h30`. */
export function formatTimeRange(start?: string | null, end?: string | null): string {
  const a = formatTime(start);
  const b = formatTime(end);
  if (a && b) return `${a} – ${b}`;
  return a || b;
}
