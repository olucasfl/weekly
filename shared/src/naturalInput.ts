/**
 * Parser pt-BR de linguagem natural (F1).
 *
 * `"academia terça 7h toda semana"` → título "academia", terça, 07:00, semanal.
 * O resultado **preenche o formulário visível** e nunca salva direto — essa é a
 * mitigação do único risco médio da Etapa 1: parser de data em português erra
 * silenciosamente, e a pessoa precisa ver o que ele entendeu antes de confirmar.
 *
 * Determinístico, sem dependência, sem rede, sem IA. Tudo que ele não reconhecer fica
 * no título, que é o comportamento certo: "ligar para a vó" vira só um item chamado
 * "ligar para a vó".
 *
 * Ordem de casamento: do mais específico para o mais genérico. "todo dia 5" é mensal
 * no dia 5; "todo dia" sozinho é diário. Se o genérico casasse primeiro, o 5 viraria
 * parte do título.
 */
import { addDaysISO, isValidISODate, parseISODate, todayISO } from './dates.js';

export type Recurrence =
  | 'weekly' | 'biweekly' | 'monthly_date' | 'monthly_weekday' | 'yearly';

export type MatchKind =
  | 'hora' | 'intervalo' | 'dia-da-semana' | 'repetição' | 'data' | 'importante';

export type ParsedInput = {
  /** O que sobrou depois de tirar tudo que foi reconhecido. */
  title: string;
  type: 'RECURRING' | 'SCHEDULED';
  recurrenceType?: Recurrence;
  weekdays: number[];
  date?: string;
  startTime?: string;
  endTime?: string;
  monthlyDay?: number;
  monthlyWeekday?: number;
  monthlyWeek?: number;
  yearlyMonth?: number;
  important?: boolean;
  /** Os trechos consumidos, para a interface mostrar o que ela entendeu. */
  matched: { text: string; kind: MatchKind }[];
};

/**
 * `\b` do JavaScript não serve para português.
 *
 * `\b` marca a transição entre `\w` e não-`\w`, e `\w` é só `[A-Za-z0-9_]`. Letra
 * acentuada não é `\w`, então `/\bamanhã\b/` **nunca casa** "amanhã" no fim da frase:
 * depois do `ã` não existe transição nenhuma. O mesmo valia para "terça", "sábado" e
 * "março". Daí estes dois limites, com `\p{L}` e a flag `u`.
 *
 * Nos padrões abaixo, `«` é o limite da esquerda e `»` o da direita.
 */
const LEFT = String.raw`(?<![\p{L}\p{N}_])`;
const RIGHT = String.raw`(?![\p{L}\p{N}_])`;

function rx(source: string, flags = 'iu'): RegExp {
  return new RegExp(source.split('«').join(LEFT).split('»').join(RIGHT), flags);
}

const WEEKDAYS: [string, number[]][] = [
  ['«(domingos?|dom)»', [0]],
  ['«(segundas?(?:-feiras?)?|seg)»', [1]],
  ['«(ter[çc]as?(?:-feiras?)?|ter)»', [2]],
  ['«(quartas?(?:-feiras?)?|qua)»', [3]],
  ['«(quintas?(?:-feiras?)?|qui)»', [4]],
  ['«(sextas?(?:-feiras?)?|sex)»', [5]],
  ['«(s[áa]bados?|s[áa]b)»', [6]],
  ['«(fins? de semana|fim de semana|finais de semana)»', [0, 6]],
  ['«(dias? [úu]teis|durante a semana|de segunda a sexta)»', [1, 2, 3, 4, 5]],
];

const MONTHS = [
  'janeiro', 'fevereiro', 'mar[çc]o', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const RE = {
  // `(?:[:h](\d{2})|h)?` aceita as quatro formas que aparecem de verdade: `14`,
  // `14h`, `14:30` e `14h30`. Sem a alternativa `|h` solta, "das 14h às 15h30" não
  // casava: o `h` exigia dois dígitos logo depois e o padrão inteiro falhava.
  range: rx(String.raw`«(?:das?\s+)?(\d{1,2})(?:[:h](\d{2})|h)?\s*(?:-|–|[àa]s|at[ée]|a)\s*(\d{1,2})(?:[:h](\d{2})|h)?»`),
  noon: rx('«meio[- ]dia»'),
  midnight: rx('«meia[- ]noite»'),
  hour: rx(String.raw`«(?:[àa]s\s+)?(\d{1,2})(?::(\d{2})|h(\d{2})?)»`),
  yearly: rx('«(todo o? ?ano|anual(mente)?|todos os anos)»'),
  biweekly: rx('«(quinzenal(mente)?|a cada (quinze|15) dias|de (quinze|15) em (quinze|15) dias|toda quinzena)»'),
  monthly: rx('«(todo o? ?m[êe]s|mensal(mente)?|todos os meses)»'),
  daily: rx('«(todos os dias|todo dia|diariamente|di[áa]ri[oa])»'),
  weekly: rx('«(toda semana|todas as semanas|semanal(mente)?)»'),
  monthlyDay: rx(String.raw`«(?:todo\s+)?dia\s+(\d{1,2})»(?!\s*[:h]\d)`),
  dayOfMonthByName: rx(String.raw`«(?:todo\s+)?(?:dia\s+)?(\d{1,2})\s+de\s+(${MONTHS.join('|')})»`),
  relative: rx('«(depois de amanh[ãa]|amanh[ãa]|hoje|ontem)»'),
  numericDate: rx(String.raw`«(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?»`),
  important: rx('«(importante|urgente)»'),
  leadingFiller: rx('^\\s*«(toda|todo|todas as|todos os|[àa]s|no|na|em|de|do|da)»', 'giu'),
  trailingFiller: rx('«(toda|todo|todas as|todos os|[àa]s|no|na|em|de|do|da)»\\s*$', 'giu'),
};

/** Trecho reconhecido, com onde ele estava, para ser recortado do título depois. */
type Span = { start: number; end: number; kind: MatchKind };

export function parseNaturalInput(raw: string, today: string = todayISO()): ParsedInput {
  const text = raw.replace(/\s+/g, ' ').trim();
  const spans: Span[] = [];
  const out: ParsedInput = { title: '', type: 'SCHEDULED', weekdays: [], matched: [] };

  /** Marca um trecho como consumido, se ele ainda não se sobrepõe a outro. */
  function take(m: RegExpExecArray | null, kind: MatchKind): boolean {
    if (!m) return false;
    const start = m.index;
    const end = m.index + m[0].length;
    if (spans.some((s) => start < s.end && end > s.start)) return false;
    spans.push({ start, end, kind });
    return true;
  }

  function find(re: RegExp): RegExpExecArray | null {
    re.lastIndex = 0;
    return re.exec(text);
  }

  // ─── 1. intervalo de horas, antes da hora solta (que casaria só o começo) ──
  const range = find(RE.range);
  if (range && isHour(range[1]) && isHour(range[3])
      && /[:h]|das|às|as |até/i.test(range[0])) {
    if (take(range, 'intervalo')) {
      out.startTime = hhmm(range[1], range[2]);
      out.endTime = hhmm(range[3], range[4]);
    }
  }

  // ─── 2. hora ──────────────────────────────────────────────────────────────
  if (!out.startTime) {
    if (take(find(RE.noon), 'hora')) out.startTime = '12:00';
    else if (take(find(RE.midnight), 'hora')) out.startTime = '00:00';
    else {
      const t = find(RE.hour);
      if (t && isHour(t[1]) && take(t, 'hora')) out.startTime = hhmm(t[1], t[2] ?? t[3]);
    }
  }

  // ─── 3. repetição ─────────────────────────────────────────────────────────
  const byName = find(RE.dayOfMonthByName);
  const monthlyDay = find(RE.monthlyDay);
  const hasYearly = RE.yearly.test(text);
  const hasMonthly = RE.monthly.test(text);

  if (hasYearly && byName) {
    if (take(byName, 'repetição')) {
      out.recurrenceType = 'yearly';
      out.monthlyDay = Number(byName[1]);
      out.yearlyMonth = monthIndex(byName[2]) + 1;
      take(find(RE.yearly), 'repetição');
    }
  } else if (take(find(RE.biweekly), 'repetição')) {
    out.recurrenceType = 'biweekly';
  } else if (hasMonthly) {
    take(find(RE.monthly), 'repetição');
    out.recurrenceType = 'monthly_date';
    if (monthlyDay && take(monthlyDay, 'repetição')) out.monthlyDay = Number(monthlyDay[1]);
  } else if (monthlyDay && /todo\s+dia\s+\d/i.test(monthlyDay[0])) {
    if (take(monthlyDay, 'repetição')) {
      out.recurrenceType = 'monthly_date';
      out.monthlyDay = Number(monthlyDay[1]);
    }
  } else if (take(find(RE.daily), 'repetição')) {
    out.recurrenceType = 'weekly';
    out.weekdays = [0, 1, 2, 3, 4, 5, 6];
  } else if (take(find(RE.weekly), 'repetição')) {
    out.recurrenceType = 'weekly';
  }

  // ─── 4. dias da semana ────────────────────────────────────────────────────
  for (const [source, days] of WEEKDAYS) {
    const re = rx(source, 'giu');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (take(m, 'dia-da-semana')) {
        for (const d of days) if (!out.weekdays.includes(d)) out.weekdays.push(d);
      }
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  out.weekdays.sort((a, b) => a - b);

  // ─── 5. data ──────────────────────────────────────────────────────────────
  if (!out.recurrenceType) {
    const rel = find(RE.relative);
    const numeric = find(RE.numericDate);

    if (rel && take(rel, 'data')) {
      const w = rel[1].toLowerCase();
      out.date = w.startsWith('depois') ? addDaysISO(today, 2)
        : w.startsWith('amanh') ? addDaysISO(today, 1)
          : w === 'ontem' ? addDaysISO(today, -1)
            : today;
    } else if (numeric && take(numeric, 'data')) {
      const d = Number(numeric[1]);
      const mo = Number(numeric[2]);
      const y = numeric[3]
        ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3])
        : nextYearFor(today, mo, d);
      const iso = `${y}-${pad(mo)}-${pad(d)}`;
      if (isValidISODate(iso)) out.date = iso;
    } else if (byName && take(byName, 'data')) {
      const d = Number(byName[1]);
      const mo = monthIndex(byName[2]) + 1;
      const iso = `${nextYearFor(today, mo, d)}-${pad(mo)}-${pad(d)}`;
      if (isValidISODate(iso)) out.date = iso;
    }
  }

  // ─── 6. importante ────────────────────────────────────────────────────────
  if (take(find(RE.important), 'importante')) out.important = true;

  // ─── 7. decidir o tipo ────────────────────────────────────────────────────
  // Dia da semana solto ("academia terça") sem data explícita é rotina semanal: é o
  // que a pessoa quis dizer em quase todo caso, e corrigir custa um toque na pílula.
  if (out.recurrenceType || out.weekdays.length > 0) {
    out.type = 'RECURRING';
    out.recurrenceType ??= 'weekly';
  }

  if (out.type === 'RECURRING' && out.recurrenceType === 'weekly' && out.weekdays.length === 0) {
    // Palpite menos surpreendente, e aparece marcado no formulário para ser trocado.
    out.weekdays = [parseISODate(today).getDay()];
  }

  if (out.recurrenceType === 'monthly_date' || out.recurrenceType === 'yearly') {
    out.weekdays = [];
    if (out.recurrenceType === 'monthly_date' && out.monthlyDay == null) {
      out.monthlyDay = Number(today.slice(8, 10));
    }
  }

  // ─── 8. o que sobrou é o título ───────────────────────────────────────────
  out.title = cutSpans(text, spans);
  out.matched = [...spans]
    .sort((a, b) => a.start - b.start)
    .map((s) => ({ text: text.slice(s.start, s.end).trim(), kind: s.kind }));

  return out;
}

/* ─── auxiliares ───────────────────────────────────────────────────────────── */

function isHour(s: string): boolean {
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n <= 23;
}

function hhmm(h: string, m?: string): string {
  return `${pad(Number(h))}:${pad(Number(m ?? 0))}`;
}

function pad(n: number | string): string {
  return String(n).padStart(2, '0');
}

function monthIndex(name: string): number {
  return MONTHS.findIndex((m) => new RegExp(`^${m}$`, 'iu').test(name));
}

/**
 * Uma data sem ano é a **próxima** vez que ela acontece. "dentista 10/01" dito em
 * junho quer dizer janeiro do ano que vem, não o janeiro que já passou.
 */
function nextYearFor(today: string, month: number, day: number): number {
  const year = Number(today.slice(0, 4));
  return `${year}-${pad(month)}-${pad(day)}` >= today ? year : year + 1;
}

/** Tira os trechos reconhecidos e limpa as sobras de pontuação e preposição. */
function cutSpans(text: string, spans: Span[]): string {
  let s = text;
  for (const sp of [...spans].sort((a, b) => b.start - a.start)) {
    s = `${s.slice(0, sp.start)} ${s.slice(sp.end)}`;
  }
  s = s.replace(/\s+/g, ' ').trim();
  // Repete porque "reunião de quarta" deixa "de" e "academia na terça de" deixa dois.
  for (let i = 0; i < 3; i++) {
    s = s.replace(RE.trailingFiller, '').replace(RE.leadingFiller, '')
      .replace(/\s*[,;–-]\s*$/g, '').replace(/\s+/g, ' ').trim();
  }
  return s;
}

/**
 * Resumo em uma linha do que o parser entendeu, para a interface mostrar antes de a
 * pessoa confirmar: "Semanal · ter · 07:00".
 */
export function describeParsed(p: ParsedInput, dayNames: string[]): string {
  const parts: string[] = [];

  // O título vem primeiro: é o que a pessoa mais precisa conferir. Sem ele o resumo
  // dizia "10/12 · 14:30 · importante" e não dava para ver o que o parser tinha
  // deixado como nome — justamente onde ele mais erra.
  if (p.title) parts.push(p.title);

  if (p.type === 'SCHEDULED') {
    parts.push(p.date ? `${p.date.slice(8, 10)}/${p.date.slice(5, 7)}` : 'Não repete');
  } else {
    parts.push(({
      weekly: 'Semanal',
      biweekly: 'Quinzenal',
      monthly_date: 'Mensal',
      monthly_weekday: 'Mensal',
      yearly: 'Anual',
    } as const)[p.recurrenceType ?? 'weekly']);

    if (p.weekdays.length === 7) parts.push('todo dia');
    else if (p.weekdays.length > 0) parts.push(p.weekdays.map((d) => dayNames[d]).join(', '));

    if (p.recurrenceType === 'yearly' && p.monthlyDay != null && p.yearlyMonth != null) {
      parts.push(`${p.monthlyDay}/${pad(p.yearlyMonth)}`);
    } else if (p.monthlyDay != null) {
      parts.push(`dia ${p.monthlyDay}`);
    }
  }

  if (p.startTime) parts.push(p.endTime ? `${p.startTime}–${p.endTime}` : p.startTime);
  if (p.important) parts.push('importante');
  return parts.join(' · ');
}
