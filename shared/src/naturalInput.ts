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
import { addDaysISO, isValidISODate, mondayOfISO, parseISODate, todayISO } from './dates.js';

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
  /**
   * As formas que as pessoas realmente escrevem: `15`, `15h`, `15h30`, `15:00`,
   * `15 horas`, `15hs`, `15 h`. O `horas?|hs?` solto depois do espaço é o que
   * aceita "as 15 horas" — sem ele só "15h" colado funcionava.
   */
  hour: rx(String.raw`«(?:[àa]s\s+)?(\d{1,2})\s*(?::(\d{2})|h(?:oras?)?(\d{2})?|\s+horas?|hs)»`),
  /**
   * "3 da tarde" = 15:00, num padrão só.
   *
   * Tem de ser um padrão só porque o número sozinho (\"3\") não é hora para o
   * `hour` — ele exige `h` ou `:`. Em dois padrões, "3 da tarde" deixava o "3"
   * no título e o item virava "almoço 3".
   */
  hourWithPart: rx(String.raw`«(?:[àa]s\s+)?(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|horas?)?\s+d[ae]\s+(manh[ãa]|tarde|noite|madrugada)»`),
  /** O período sozinho, quando a hora já foi lida: "às 15h da tarde". */
  dayPart: rx(String.raw`«(?:d[ae]\s+)?(manh[ãa]|tarde|noite|madrugada)»`),
  yearly: rx('«(todo o? ?ano|anual(mente)?|todos os anos)»'),
  biweekly: rx('«(quinzenal(mente)?|a cada (quinze|15) dias|de (quinze|15) em (quinze|15) dias|toda quinzena)»'),
  monthly: rx('«(todo o? ?m[êe]s|mensal(mente)?|todos os meses)»'),
  daily: rx('«(todos os dias|todo dia|diariamente|di[áa]ri[oa])»'),
  weekly: rx('«(toda semana|todas as semanas|semanal(mente)?)»'),
  monthlyDay: rx(String.raw`«(?:todo\s+)?dia\s+(\d{1,2})»(?!\s*[:h]\d)`),
  /**
   * "toda primeira segunda do mês" — mensal por dia-da-semana.
   *
   * Ordinal e dia da semana colidem em português: em "primeira segunda" o
   * "segunda" é o dia; em "segunda semana" é o ordinal. Por isso o padrão exige
   * os três pedaços juntos (ordinal + dia + "do mês"), e é consumido ANTES da
   * varredura de dias da semana — que senão levaria o "segunda" embora e deixaria
   * "toda primeira do mês" no título.
   */
  monthlyWeekday: rx(String.raw`«(?:toda?\s+)?(primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|[úu]ltim[ao])\s+(domingos?|segundas?|ter[çc]as?|quartas?|quintas?|sextas?|s[áa]bados?)(?:-feiras?)?\s+(?:do|de cada)\s+m[êe]s»`),
  dayOfMonthByName: rx(String.raw`«(?:todo\s+)?(?:dia\s+)?(\d{1,2})\s+de\s+(${MONTHS.join('|')})»`),
  relative: rx('«(depois de amanh[ãa]|amanh[ãa]|hoje|ontem)»'),
  /*
   * "daqui 2 dias", "em 3 semanas", "dentro de um mês".
   *
   * O prefixo é obrigatório, e é ele que separa isto de recorrência: "a cada 15
   * dias" é quinzenal e "em 15 dias" é uma data. Sem exigir `daqui|em|dentro de`,
   * o padrão comeria o "15 dias" do quinzenal e o transformaria num evento solto.
   */
  offset: rx(String.raw`«(?:daqui\s+a?\s*|em\s+|dentro\s+d[eo]\s+)(\d{1,3}|um|uma|dois|duas|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|vinte|trinta)\s+(dias?|semanas?|m[êe]s(?:es)?|anos?)»`),
  /** "semana que vem", "próximo mês", "ano que vem". */
  nextPeriod: rx(String.raw`«(?:n[ao]\s+)?(?:pr[óo]xim[ao]\s+(semana|m[êe]s|ano)|(semana|m[êe]s|ano)\s+que\s+vem)»`),
  numericDate: rx(String.raw`«(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?»`),
  important: rx('«(importante|urgente)»'),
  /** Só o período, sem hora: "todo sábado de manhã". */
  bareDayPart: rx(String.raw`«d[ae]\s+(manh[ãa]|tarde|noite)»`),
  leadingFiller: rx('^\\s*«(toda|todo|todas as|todos os|[àa]s|no|na|em|de|do|da|e)»', 'giu'),
  trailingFiller: rx('«(toda|todo|todas as|todos os|[àa]s|no|na|em|de|do|da|e)»\\s*$', 'giu'),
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

  // ─── 0. datas, ANTES das horas ────────────────────────────────────────────
  //
  // Esta ordem é o conserto de dois erros que gravavam hora errada sem avisar:
  //
  //   "dentista dia 20 as 9h"  →  das 20:00 às 09:00
  //   "médico 15/01 às 8h"     →  das 01:00 às 08:00
  //
  // O padrão de intervalo aceita hora sem `h` ("das 14 às 15"), então ele casava
  // o "20" de "dia 20" e o "01" de "15/01" como se fossem horas. Reconhecendo a
  // data primeiro, o trecho fica marcado como consumido e `take()` recusa a
  // sobreposição — o intervalo nem chega a existir.
  const byName = find(RE.dayOfMonthByName);
  const hasYearly = RE.yearly.test(text);

  // "3 de março" fica reservado para a regra anual; nos outros casos é data.
  if (!hasYearly && byName && take(byName, 'data')) {
    const d = Number(byName[1]);
    const mo = monthIndex(byName[2]) + 1;
    const iso = `${nextYearFor(today, mo, d)}-${pad(mo)}-${pad(d)}`;
    if (isValidISODate(iso)) out.date = iso;
  }

  if (!out.date) {
    const numeric = find(RE.numericDate);
    if (numeric && take(numeric, 'data')) {
      const d = Number(numeric[1]);
      const mo = Number(numeric[2]);
      const y = numeric[3]
        ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3])
        : nextYearFor(today, mo, d);
      const iso = `${y}-${pad(mo)}-${pad(d)}`;
      if (isValidISODate(iso)) out.date = iso;
    }
  }

  // "dia 20" sozinho é uma data — o dia 20 que vem. Só vira regra mensal com
  // "todo" ("todo dia 5") ou junto de "todo mês", e esses ficam para a seção 3.
  if (!out.date && !hasYearly && !RE.monthly.test(text)) {
    const dayOnly = find(RE.monthlyDay);
    if (dayOnly && !/todo\s+dia/iu.test(dayOnly[0]) && take(dayOnly, 'data')) {
      const d = Number(dayOnly[1]);
      const iso = nextDateForDay(today, d);
      if (iso) out.date = iso;
    }
  }

  /*
   * Deslocamentos: "daqui 2 dias", "em 3 semanas", "semana que vem".
   *
   * Vem ANTES de `relative` porque "daqui a um dia" contém "dia", e porque o
   * trecho inteiro precisa sair do título — era ele que fazia o item nascer
   * chamado "trabalho daqui 2 dias".
   */
  const offset = find(RE.offset);
  let offsetDate: string | undefined;
  if (offset && take(offset, 'data')) {
    const n = numberFromWord(offset[1]);
    const unit = offset[2].toLowerCase();
    offsetDate = unit.startsWith('dia') ? addDaysISO(today, n)
      : unit.startsWith('semana') ? addDaysISO(today, n * 7)
        : unit.startsWith('ano') ? addMonthsToISO(today, n * 12)
          : addMonthsToISO(today, n);
  }

  const period = find(RE.nextPeriod);
  if (!offsetDate && period && take(period, 'data')) {
    const unit = (period[1] ?? period[2]).toLowerCase();
    // "semana que vem" é a SEGUNDA da semana seguinte, não "hoje + 7": quem diz
    // isso está apontando para a semana, e a semana começa na segunda.
    offsetDate = unit.startsWith('semana') ? addDaysISO(mondayOfISO(today), 7)
      : unit.startsWith('ano') ? addMonthsToISO(today, 12)
        : addMonthsToISO(today, 1);
  }
  if (offsetDate) out.date = offsetDate;

  // "hoje", "amanhã". Consumido mesmo quando há recorrência: antes ficava no
  // título ("hoje academia a cada 15 dias" virava o item "hoje academia"), e numa
  // rotina a data é o começo dela, que é justamente o que "hoje" quer dizer.
  const relative = find(RE.relative);
  const relativeDate = relative && take(relative, 'data')
    ? (() => {
      const w = relative[1].toLowerCase();
      return w.startsWith('depois') ? addDaysISO(today, 2)
        : w.startsWith('amanh') ? addDaysISO(today, 1)
          : w === 'ontem' ? addDaysISO(today, -1)
            : today;
    })()
    : undefined;
  if (relativeDate && !out.date) out.date = relativeDate;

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
    // "3 da tarde" primeiro: casa número + período de uma vez.
    const withPart = find(RE.hourWithPart);
    if (withPart && isHour(withPart[1]) && take(withPart, 'hora')) {
      // O turno vai aqui, e não no bloco de `dayPart` abaixo: aquele depende de
      // `take` e o trecho já está consumido, então ele nunca rodaria.
      out.startTime = shiftToDayPart(hhmm(withPart[1], withPart[2]), withPart[3]);
    } else if (take(find(RE.noon), 'hora')) out.startTime = '12:00';
    else if (take(find(RE.midnight), 'hora')) out.startTime = '00:00';
    else {
      const t = find(RE.hour);
      if (t && isHour(t[1]) && take(t, 'hora')) out.startTime = hhmm(t[1], t[2] ?? t[3]);
    }
  }

  // "3 da tarde" → 15:00. Aplica-se depois de a hora ter sido lida, porque o
  // período corrige a hora em vez de substituí-la. Só mexe em 1–11: "15 da
  // tarde" já é inequívoco, e somar 12 daria 27.
  if (out.startTime) {
    const part = find(RE.dayPart);
    if (part && take(part, 'hora')) out.startTime = shiftToDayPart(out.startTime, part[1]);
  } else {
    // Sem hora nenhuma, "de manhã" vira um palpite visível no formulário. Deixar
    // no título seria pior: viraria um item chamado "limpar a casa de manhã".
    const bare = find(RE.bareDayPart);
    if (bare && take(bare, 'hora')) {
      const p = bare[1].toLowerCase();
      out.startTime = p.startsWith('manh') ? '08:00' : p === 'tarde' ? '14:00' : '20:00';
    }
  }

  // ─── 3. repetição ─────────────────────────────────────────────────────────
  const monthlyDay = find(RE.monthlyDay);
  const monthlyWeekday = find(RE.monthlyWeekday);
  const hasMonthly = RE.monthly.test(text);

  if (hasYearly && byName) {
    if (take(byName, 'repetição')) {
      out.recurrenceType = 'yearly';
      out.monthlyDay = Number(byName[1]);
      out.yearlyMonth = monthIndex(byName[2]) + 1;
      take(find(RE.yearly), 'repetição');
    }
  } else if (monthlyWeekday && take(monthlyWeekday, 'repetição')) {
    // "toda primeira segunda do mês". Consumido aqui, antes da varredura de dias
    // da semana, senão ela levaria o "segunda" e sobraria "primeira do mês".
    out.recurrenceType = 'monthly_weekday';
    out.monthlyWeek = ordinalToWeek(monthlyWeekday[1]);
    out.monthlyWeekday = weekdayIndex(monthlyWeekday[2]);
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

  // Quinzenal sem dia é inválido para a API (`biweekly` exige `weekdays`), e
  // "academia a cada 15 dias" não diz o dia. O de hoje é o palpite certo: a
  // pessoa está cadastrando agora, e aparece marcado para ser trocado.
  if (out.recurrenceType === 'biweekly' && out.weekdays.length === 0) {
    out.weekdays = [parseISODate(out.date ?? today).getDay()];
  }

  if (out.recurrenceType === 'monthly_weekday') out.weekdays = [];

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

/** "primeira" → 1 · "última" → -1, que é como o motor representa a última do mês. */
function ordinalToWeek(word: string): number {
  const w = word.toLowerCase();
  if (w.startsWith('últim') || w.startsWith('ultim')) return -1;
  if (w.startsWith('primeir')) return 1;
  if (w.startsWith('segund')) return 2;
  if (w.startsWith('terceir')) return 3;
  return 4;
}

/** Nome do dia → índice, com domingo em 0, como no `Date.getDay()`. */
function weekdayIndex(name: string): number {
  const n = name.toLowerCase();
  if (n.startsWith('domingo')) return 0;
  if (n.startsWith('segunda')) return 1;
  if (n.startsWith('ter')) return 2;
  if (n.startsWith('quarta')) return 3;
  if (n.startsWith('quinta')) return 4;
  if (n.startsWith('sexta')) return 5;
  return 6;
}

/**
 * "3 da tarde" → 15:00.
 *
 * Só mexe em 1–11: "15 da tarde" já é inequívoco, e somar 12 daria 27. Meia-noite
 * dita como "12 da madrugada" vira 00:00.
 */
function shiftToDayPart(time: string, part: string): string {
  const h = Number(time.slice(0, 2));
  const p = part.toLowerCase();
  if ((p === 'tarde' || p === 'noite') && h >= 1 && h <= 11) {
    return `${pad(h + 12)}${time.slice(2)}`;
  }
  if (p.startsWith('madrugada') && h === 12) return `00${time.slice(2)}`;
  return time;
}

function monthIndex(name: string): number {
  return MONTHS.findIndex((m) => new RegExp(`^${m}$`, 'iu').test(name));
}

/** "dia 20" é o dia 20 que vem: este mês se ainda não passou, senão o que vem. */
/** "três" → 3. Números por extenso até os que alguém escreveria numa frase. */
const WORD_NUM: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, vinte: 20, trinta: 30,
};

function numberFromWord(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : (WORD_NUM[raw.toLowerCase()] ?? 1);
}

/**
 * Soma meses a uma data ISO, **grudando no último dia** quando o mês destino é
 * mais curto: 31/01 + 1 mês é 28/02, não 03/03. O `Date` do JS transborda
 * calado, e "daqui um mês" virando o dia 3 do mês seguinte é o tipo de erro que
 * ninguém confere depois.
 */
function addMonthsToISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + n, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  const dia = String(Math.min(d, ultimo)).padStart(2, '0');
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${dia}`;
}

function nextDateForDay(today: string, day: number): string | null {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const thisMonth = `${year}-${pad(month)}-${pad(day)}`;
  if (isValidISODate(thisMonth) && thisMonth >= today) return thisMonth;
  const nextMonth = month === 12 ? `${year + 1}-01` : `${year}-${pad(month + 1)}`;
  const candidate = `${nextMonth}-${pad(day)}`;
  return isValidISODate(candidate) ? candidate : null;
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
      .replace(/\s*[,;:–-]\s*$/g, '')
      // "importante: prova" deixava ": prova" — a pontuação da frente também sai.
      .replace(/^\s*[,;:.–-]+\s*/g, '')
      .replace(/\s+/g, ' ').trim();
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
