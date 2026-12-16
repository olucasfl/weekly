export const EVENT_COLOR = '#f43f5e';

export const MONTH_NAMES      = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MONTH_NAMES_LC   = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const MONTH_NAMES_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const DAY_NAMES        = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DAY_NAMES_FULL   = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** As opções de antecedência do lembrete, como a API as guarda (minutos). */
export const REMINDER_OPTIONS: [number, string][] = [
  [0,    'Na hora'],
  [5,    '5 minutos antes'],
  [15,   '15 minutos antes'],
  [30,   '30 minutos antes'],
  [60,   '1 hora antes'],
  [120,  '2 horas antes'],
  [360,  '6 horas antes'],
  [1440, '1 dia antes'],
  [2880, '2 dias antes'],
];

/** A partir de quantos dias o evento importante começa a avisar. */
export const COUNTDOWN_OPTIONS: [number, string][] = [
  [0,  'Sem contagem'],
  [1,  '1 dia antes'],
  [3,  '3 dias antes'],
  [7,  '1 semana antes'],
  [14, '2 semanas antes'],
  [30, '1 mês antes'],
  [60, '2 meses antes'],
];

/** Paleta sugerida ao criar categoria — os tons das categorias semeadas do guia. */
/** Agendas têm paleta PRÓPRIA, sem nenhum tom de categoria (e marcador quadrado, não redondo):
 *  categoria é "tipo de coisa", agenda é "de quem/onde" — não podem se confundir. */
export const AGENDA_COLORS = [
  '#0891B2', '#4D7C0F', '#BE185D', '#7C2D12', '#1E3A8A', '#374151',
];

export const CATEGORY_COLORS = [
  '#0E9A86', '#5B46E5', '#B07A07', '#C73F23',
  '#E35B3C', '#2563EB', '#9333EA', '#64748B',
];
