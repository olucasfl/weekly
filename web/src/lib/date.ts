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

/**
 * Os índices de dia da semana (0=dom … 6=sáb) na ordem da preferência.
 *
 * Par de `orderedDayNames()`: o item `i` de um é o nome do item `i` do outro. Sem
 * isto, cada tela refazia a conta de offset à mão e uma delas sempre errava.
 */
export function orderedWeekdays(): number[] {
  return weekStartsSunday()
    ? [0, 1, 2, 3, 4, 5, 6]
    : [1, 2, 3, 4, 5, 6, 0];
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

/** `terça` → `Terça`, sem tocar no resto da frase (`de` continua minúsculo). */
export function capitalizeFirst(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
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
  const monday = mondayOfISO(iso);
  // A quinta-feira decide a que ano a semana pertence (regra ISO-8601): é por isso
  // que 31/12 pode cair na semana 1 do ano seguinte.
  const isoYear = Number(addDaysISO(monday, 3).slice(0, 4));
  const week1Monday = mondayOfISO(`${isoYear}-01-04`);
  // Segunda contra segunda. Comparar a segunda da semana 1 com a QUINTA desta semana
  // deixava um resto de 3 dias e a divisão por 7 devolvia 50,428…
  return 1 + diffDays(week1Monday, monday) / 7;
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

/**
 * A próxima vez que um item cai, a partir de hoje. Serve para ORDENAR a Agenda.
 *
 * Por que existe, já que há um motor de recorrência: aquele motor vive no
 * `shared/` e expande uma SEMANA de ocorrências no servidor. A Agenda lista
 * itens, não ocorrências, e precisava de uma chave de ordem — pedir ao servidor
 * um ano de expansão para ordenar uma lista seria caro e lento.
 *
 * O que isto decide é a ORDEM, nunca o que aparece na tela nem quando um
 * lembrete dispara. Se errar um caso de borda (a 5ª terça de um mês que não a
 * tem), o custo é um cartão fora de lugar, não um dia perdido.
 *
 * Devolve `null` para o que não tem data nenhuma — esses vão para o fim.
 */
export function nextOccurrenceISO(
  item: {
    type: 'RECURRING' | 'SCHEDULED';
    date?: string | null;
    endDate?: string | null;
    weekdays: number[];
    recurrenceType: string;
    monthlyDay?: number | null;
    monthlyWeekday?: number | null;
    monthlyWeek?: number | null;
    yearlyMonth?: number | null;
  },
  today: string = todayISO(),
): string | null {
  // Evento: a própria data. Um intervalo que já começou e não terminou conta
  // como hoje, senão um evento de uma semana afundaria na lista no segundo dia.
  if (item.type === 'SCHEDULED') {
    if (!item.date) return null;
    if (item.endDate && item.date <= today && today <= item.endDate) return today;
    return item.date;
  }

  const [ano, mes, dia] = today.split('-').map(Number);
  const iso = (a: number, m: number, d: number) =>
    `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const diasNoMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

  switch (item.recurrenceType) {
    case 'yearly': {
      if (!item.yearlyMonth || !item.monthlyDay) return null;
      const esteAno = iso(ano, item.yearlyMonth, Math.min(item.monthlyDay, diasNoMes(ano, item.yearlyMonth)));
      if (esteAno >= today) return esteAno;
      return iso(ano + 1, item.yearlyMonth, Math.min(item.monthlyDay, diasNoMes(ano + 1, item.yearlyMonth)));
    }
    case 'monthly_date': {
      if (!item.monthlyDay) return null;
      const esteMes = iso(ano, mes, Math.min(item.monthlyDay, diasNoMes(ano, mes)));
      if (esteMes >= today) return esteMes;
      const a = mes === 12 ? ano + 1 : ano;
      const m = mes === 12 ? 1 : mes + 1;
      return iso(a, m, Math.min(item.monthlyDay, diasNoMes(a, m)));
    }
    case 'monthly_weekday': {
      if (item.monthlyWeekday == null || item.monthlyWeek == null) return null;
      for (const salto of [0, 1]) {
        const a = mes + salto > 12 ? ano + 1 : ano;
        const m = mes + salto > 12 ? 1 : mes + salto;
        const total = diasNoMes(a, m);
        const casam: number[] = [];
        for (let d = 1; d <= total; d++) {
          if (new Date(Date.UTC(a, m - 1, d)).getUTCDay() === item.monthlyWeekday) casam.push(d);
        }
        const escolhido = item.monthlyWeek === -1 ? casam[casam.length - 1] : casam[item.monthlyWeek - 1];
        if (escolhido == null) continue;
        const candidato = iso(a, m, escolhido);
        if (candidato >= today) return candidato;
      }
      return null;
    }
    default: {
      // weekly e biweekly: o próximo dia da semana que casa, dentro de 14 dias.
      // A âncora da quinzenal não entra — para ORDENAR, errar uma semana é
      // menos ruim do que reimplementar o motor aqui e os dois discordarem.
      if (item.weekdays.length === 0) return null;
      const base = new Date(Date.UTC(ano, mes - 1, dia));
      for (let i = 0; i < 14; i++) {
        const d = new Date(base);
        d.setUTCDate(d.getUTCDate() + i);
        if (item.weekdays.includes(d.getUTCDay())) return d.toISOString().slice(0, 10);
      }
      return null;
    }
  }
}
