import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TaskLike } from '../../../../shared/src/recurrence.js';

/**
 * A apólice de seguro do motor de recorrência (ideia T1 do plano).
 *
 * `shared/src/recurrence.ts` é o pedaço mais frágil do projeto e este é o único
 * guard-rail automatizado da lógica de datas. Todo caso aqui passa `today` explícito e
 * usa datas fixas de calendário — nada de `new Date()`, para o teste não mudar de
 * resultado conforme a hora em que roda nem conforme o fuso da máquina.
 *
 * Calendário de referência (junho de 2026):
 *
 *   junho/2026        Se Te Qu Qu Se Sá Do
 *   semana 1                1  2  3  4  5  6  7
 *   semana 2                8  9 10 11 12 13 14
 *   semana 3               15 16 17 18 19 20 21
 *   semana 4               22 23 24 25 26 27 28
 *   semana 5               29 30
 *
 * 2026-06-08 é uma segunda-feira. 2026-06-15 é a 3ª segunda; 2026-06-29 é a última.
 */

type Completion = { taskId: string; date: string; done: boolean; skipped: boolean };

let completions: Completion[] = [];

vi.mock('../completions/completions.service.js', () => ({
  getCompletionsForRange: vi.fn(async () => completions),
  getStepCompletionsForRange: vi.fn(async () => []),
}));
vi.mock('../tasks/tasks.service.js', () => ({
  getStepsForTaskIds: vi.fn(async () => []),
}));

const { getWeekOccurrences } = await import('./week.service.js');

/** Base de uma rotina/evento: só o que o motor exige, o resto cada caso preenche. */
function task(partial: Partial<TaskLike> & { id: string }): TaskLike {
  return {
    title: `Tarefa ${partial.id}`,
    type: 'RECURRING',
    weekdays: [],
    startTime: '09:00',
    active: true,
    ...partial,
  } as TaskLike;
}

/** Datas das ocorrências geradas, ordenadas — é o que quase todo caso compara. */
async function datesOf(tasks: TaskLike[], weekStart: string, today: string) {
  const items = await getWeekOccurrences('user-1', tasks, weekStart, today);
  return items.map((i) => i.date);
}

const WEEK = '2026-06-08';        // segunda
const TODAY = '2026-06-08';       // "hoje" default dos casos que não dependem disso

beforeEach(() => {
  completions = [];
});

describe('semanal', () => {
  it('expande nos dias da semana marcados', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1, 3, 5], recurrenceType: 'weekly' })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-08', '2026-06-10', '2026-06-12']);
  });

  it('não gera ocorrência antes da data de início da rotina', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1, 2, 3, 4, 5], recurrenceType: 'weekly', date: '2026-06-11' })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-11', '2026-06-12']);
  });

  it('rotina sem recurrenceType cai em semanal', async () => {
    const dates = await datesOf([task({ id: '1', weekdays: [2] })], WEEK, TODAY);
    expect(dates).toEqual(['2026-06-09']);
  });

  it('ignora rotina inativa', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1, 2, 3], active: false })],
      WEEK, TODAY,
    );
    expect(dates).toEqual([]);
  });
});

describe('agendado (evento)', () => {
  it('aparece no dia dele quando cai na semana', async () => {
    const dates = await datesOf(
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-10' })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-10']);
  });

  it('não aparece quando a data está fora da semana', async () => {
    const dates = await datesOf(
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-20' })],
      WEEK, TODAY,
    );
    expect(dates).toEqual([]);
  });

  it('multi-dia gera uma ocorrência por dia, com start/middle/end', async () => {
    const items = await getWeekOccurrences(
      'user-1',
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-09', endDate: '2026-06-11' })],
      WEEK, TODAY,
    );
    expect(items.map((i) => [i.date, i.multiDayPos])).toEqual([
      ['2026-06-09', 'start'],
      ['2026-06-10', 'middle'],
      ['2026-06-11', 'end'],
    ]);
    expect(items.every((i) => i.isMultiDay)).toBe(true);
  });

  it('multi-dia que começa antes da semana entra só com os dias de dentro', async () => {
    const items = await getWeekOccurrences(
      'user-1',
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-05', endDate: '2026-06-09' })],
      WEEK, TODAY,
    );
    expect(items.map((i) => [i.date, i.multiDayPos])).toEqual([
      ['2026-06-08', 'middle'],
      ['2026-06-09', 'end'],
    ]);
  });

  it('multi-dia que termina depois da semana entra só com os dias de dentro', async () => {
    const items = await getWeekOccurrences(
      'user-1',
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-13', endDate: '2026-06-17' })],
      WEEK, TODAY,
    );
    expect(items.map((i) => [i.date, i.multiDayPos])).toEqual([
      ['2026-06-13', 'start'],
      ['2026-06-14', 'middle'],
    ]);
  });
});

describe('quinzenal', () => {
  const biweekly = (anchor: string) =>
    [task({ id: '1', weekdays: [3], recurrenceType: 'biweekly', biweeklyAnchor: anchor })];

  it('ocorre na semana da âncora', async () => {
    expect(await datesOf(biweekly('2026-06-08'), WEEK, TODAY)).toEqual(['2026-06-10']);
  });

  it('não ocorre na semana seguinte à âncora', async () => {
    expect(await datesOf(biweekly('2026-06-08'), '2026-06-15', TODAY)).toEqual([]);
  });

  it('volta a ocorrer duas semanas depois da âncora', async () => {
    expect(await datesOf(biweekly('2026-06-08'), '2026-06-22', TODAY)).toEqual(['2026-06-24']);
  });

  it('aceita âncora em qualquer dia da semana, não só na segunda', async () => {
    // 2026-06-11 é quinta; a segunda dessa semana é 08/06, então a paridade é a mesma.
    expect(await datesOf(biweekly('2026-06-11'), WEEK, TODAY)).toEqual(['2026-06-10']);
  });

  it('funciona com âncora no futuro (paridade é simétrica)', async () => {
    expect(await datesOf(biweekly('2026-06-22'), WEEK, TODAY)).toEqual(['2026-06-10']);
    expect(await datesOf(biweekly('2026-06-22'), '2026-06-15', TODAY)).toEqual([]);
  });
});

describe('mensal por dia do mês', () => {
  it('ocorre quando o dia cai na semana', async () => {
    const dates = await datesOf(
      [task({ id: '1', recurrenceType: 'monthly_date', monthlyDay: 10 })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-10']);
  });

  it('não ocorre quando o dia não cai na semana', async () => {
    const dates = await datesOf(
      [task({ id: '1', recurrenceType: 'monthly_date', monthlyDay: 25 })],
      WEEK, TODAY,
    );
    expect(dates).toEqual([]);
  });
});

describe('mensal por dia da semana', () => {
  it('3ª segunda-feira do mês', async () => {
    const tasks = [task({
      id: '1', recurrenceType: 'monthly_weekday', monthlyWeekday: 1, monthlyWeek: 3,
    })];
    expect(await datesOf(tasks, '2026-06-15', TODAY)).toEqual(['2026-06-15']);
    expect(await datesOf(tasks, WEEK, TODAY)).toEqual([]);
  });

  it('última segunda-feira do mês (monthlyWeek: -1)', async () => {
    const tasks = [task({
      id: '1', recurrenceType: 'monthly_weekday', monthlyWeekday: 1, monthlyWeek: -1,
    })];
    // 29/06 é a última segunda de junho; 22/06 não é.
    expect(await datesOf(tasks, '2026-06-29', TODAY)).toEqual(['2026-06-29']);
    expect(await datesOf(tasks, '2026-06-22', TODAY)).toEqual([]);
  });
});

describe('anual', () => {
  it('ocorre no mês e dia certos', async () => {
    const dates = await datesOf(
      [task({ id: '1', recurrenceType: 'yearly', yearlyMonth: 6, monthlyDay: 11 })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-11']);
  });

  it('não ocorre numa semana de outro mês', async () => {
    const dates = await datesOf(
      [task({ id: '1', recurrenceType: 'yearly', yearlyMonth: 7, monthlyDay: 11 })],
      WEEK, TODAY,
    );
    expect(dates).toEqual([]);
  });
});

describe('dias extras', () => {
  it('adiciona um dia fora dos weekdays da rotina', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1], recurrenceType: 'weekly', extraDays: ['2026-06-11'] })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-08', '2026-06-11']);
  });

  it('não duplica um dia que a rotina já geraria', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1], recurrenceType: 'weekly', extraDays: ['2026-06-08'] })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-08']);
  });

  it('ignora dia extra fora da semana pedida', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [1], recurrenceType: 'weekly', extraDays: ['2026-06-20'] })],
      WEEK, TODAY,
    );
    expect(dates).toEqual(['2026-06-08']);
  });
});

describe('apagada (deletedAt) — apagar corta de hoje em diante', () => {
  const academia = (deletedAt: string) =>
    [task({ id: '1', weekdays: [1, 3, 5], recurrenceType: 'weekly', deletedAt })];

  it('mantém as ocorrências passadas, mesmo sem estarem feitas', async () => {
    // hoje = quinta 11/06; apagada hoje. Segunda e quarta são passado e ficam.
    const dates = await datesOf(academia('2026-06-11'), WEEK, '2026-06-11');
    expect(dates).toEqual(['2026-06-08', '2026-06-10']);
  });

  it('esconde a ocorrência de hoje quando ainda não foi feita', async () => {
    const dates = await datesOf(academia('2026-06-10'), WEEK, '2026-06-10');
    expect(dates).not.toContain('2026-06-10');
  });

  it('mantém a ocorrência de hoje quando ela está marcada como feita', async () => {
    completions = [{ taskId: '1', date: '2026-06-10', done: true, skipped: false }];
    const dates = await datesOf(academia('2026-06-10'), WEEK, '2026-06-10');
    expect(dates).toContain('2026-06-10');
  });

  it('esconde as ocorrências futuras', async () => {
    const dates = await datesOf(academia('2026-06-08'), WEEK, '2026-06-08');
    expect(dates).toEqual([]);
  });

  it('evento passado apagado continua no dia dele', async () => {
    const dates = await datesOf(
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-09', deletedAt: '2026-06-11' })],
      WEEK, '2026-06-11',
    );
    expect(dates).toEqual(['2026-06-09']);
  });
});

describe('pausada (pausedUntil)', () => {
  it('esconde o que está entre hoje e o fim da pausa, e mantém o passado', async () => {
    const dates = await datesOf(
      [task({
        id: '1', weekdays: [0, 1, 2, 3, 4, 5, 6], recurrenceType: 'weekly',
        pausedUntil: '2026-06-12',
      })],
      WEEK, '2026-06-10',
    );
    // 08 e 09 são passado e ficam; 10, 11 e 12 estão na pausa; 13 e 14 voltam.
    expect(dates).toEqual(['2026-06-08', '2026-06-09', '2026-06-13', '2026-06-14']);
  });

  it('pausa vencida não esconde nada', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [3], recurrenceType: 'weekly', pausedUntil: '2026-06-01' })],
      WEEK, '2026-06-08',
    );
    expect(dates).toEqual(['2026-06-10']);
  });
});

describe('semana começando no domingo', () => {
  it('expande os 7 dias a partir do domingo', async () => {
    const dates = await datesOf(
      [task({ id: '1', weekdays: [0, 6], recurrenceType: 'weekly' })],
      '2026-06-07', TODAY,                      // 07/06 é domingo
    );
    expect(dates).toEqual(['2026-06-07', '2026-06-13']);
  });

  it('evento no último dia da semana-domingo (sábado) entra', async () => {
    const dates = await datesOf(
      [task({ id: '1', type: 'SCHEDULED', date: '2026-06-13' })],
      '2026-06-07', TODAY,
    );
    expect(dates).toEqual(['2026-06-13']);
  });
});

describe('completions', () => {
  /*
   * F8 mudou esta regra de propósito, e este teste mudou com ela.
   *
   * Antes a ocorrência pulada era FILTRADA FORA da semana. Sumir, porém, é
   * indistinguível de nunca ter caído naquele dia: a pessoa olhava a quarta
   * vazia sem saber se tinha pulado a academia ou se a rotina não ocorria ali.
   *
   * Agora ela fica, com `skipped: true`, e a UI mostra o chip "pulei". Quem
   * conta progresso (o dashboard) é que a ignora — lá ela continua fora do
   * denominador, porque pular é uma decisão, não uma falha.
   */
  it('ocorrência pulada CONTINUA na semana, marcada como pulada', async () => {
    completions = [{ taskId: '1', date: '2026-06-10', done: false, skipped: true }];
    const items = await getWeekOccurrences(
      'user-1',
      [task({ id: '1', weekdays: [1, 3], recurrenceType: 'weekly' })],
      WEEK, TODAY,
    );

    expect(items.map((i) => i.date)).toEqual(['2026-06-08', '2026-06-10']);

    const pulada = items.find((i) => i.date === '2026-06-10')!;
    expect(pulada.skipped).toBe(true);
    expect(pulada.done).toBe(false);

    // A que não foi tocada não vem marcada como pulada.
    expect(items.find((i) => i.date === '2026-06-08')!.skipped).toBe(false);
  });

  it('ocorrência feita volta com done: true', async () => {
    completions = [{ taskId: '1', date: '2026-06-08', done: true, skipped: false }];
    const items = await getWeekOccurrences(
      'user-1',
      [task({ id: '1', weekdays: [1], recurrenceType: 'weekly' })],
      WEEK, TODAY,
    );
    expect(items[0].done).toBe(true);
  });
});

describe('today explícito', () => {
  it('a virada de "hoje" muda o que o soft-delete esconde — e nada mais', async () => {
    const tasks = [task({
      id: '1', weekdays: [1, 2, 3, 4, 5], recurrenceType: 'weekly', deletedAt: '2026-06-10',
    })];
    // Com hoje = 10/06, a ocorrência do dia 10 é "hoje" e está apagada → sai.
    expect(await datesOf(tasks, WEEK, '2026-06-10')).toEqual(['2026-06-08', '2026-06-09']);
    // Com hoje = 11/06 (o dia seguinte), a do dia 10 virou passado → fica.
    expect(await datesOf(tasks, WEEK, '2026-06-11'))
      .toEqual(['2026-06-08', '2026-06-09', '2026-06-10']);
  });
});
