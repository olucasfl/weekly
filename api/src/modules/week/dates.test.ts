import { describe, expect, it } from 'vitest';
import {
  addDaysISO, addMonths, diffDays, isValidISODate, isWithin, mondayOfISO,
  monthEndISO, monthOfISO, monthStartISO, storageWeekOfDate, storageWeekOfWeekStart,
  sundayOfISO, toISODate, todayISO, weekDaysISO, weekEndISO, weekStartISO, weekdayOfISO,
} from '../../../../shared/src/dates.js';

/**
 * `shared/src/dates.ts` é a fonte única de "hoje" e "início de semana" do projeto, e
 * substitui os `new Date().toISOString()` que deslocavam datas em um dia à noite
 * (ver `docs/refatoracao-2026.md` §1.6). Se algo aqui quebrar, quebra em todo o app.
 */
describe('toISODate / todayISO', () => {
  it('usa a data LOCAL, não UTC', () => {
    // 22:30 do dia 9 em horário local. Em UTC−3 isso é 01:30 do dia 10 em UTC:
    // `toISOString()` devolveria "2026-12-10" e era exatamente esse o bug.
    const d = new Date(2026, 11, 9, 22, 30, 0);
    expect(toISODate(d)).toBe('2026-12-09');
  });

  it('preenche mês e dia com zero à esquerda', () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('todayISO devolve a data local do momento informado', () => {
    expect(todayISO(new Date(2026, 5, 8, 23, 59, 59))).toBe('2026-06-08');
  });
});

describe('aritmética de dias', () => {
  it('soma e subtrai dias atravessando o mês', () => {
    expect(addDaysISO('2026-06-30', 1)).toBe('2026-07-01');
    expect(addDaysISO('2026-07-01', -1)).toBe('2026-06-30');
  });

  it('atravessa o ano', () => {
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('respeita ano bissexto', () => {
    expect(addDaysISO('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysISO('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('diffDays conta dias inteiros nos dois sentidos', () => {
    expect(diffDays('2026-06-08', '2026-06-15')).toBe(7);
    expect(diffDays('2026-06-15', '2026-06-08')).toBe(-7);
    expect(diffDays('2026-06-08', '2026-06-08')).toBe(0);
  });
});

describe('início e fim de semana', () => {
  it('mondayOfISO numa segunda devolve ela mesma', () => {
    expect(mondayOfISO('2026-06-08')).toBe('2026-06-08');
  });

  it('mondayOfISO num domingo volta 6 dias', () => {
    expect(mondayOfISO('2026-06-14')).toBe('2026-06-08');
  });

  it('sundayOfISO numa segunda volta 1 dia', () => {
    expect(sundayOfISO('2026-06-08')).toBe('2026-06-07');
  });

  it('weekStartISO respeita a preferência', () => {
    expect(weekStartISO('2026-06-10', false)).toBe('2026-06-08');
    expect(weekStartISO('2026-06-10', true)).toBe('2026-06-07');
  });

  it('weekDaysISO devolve os 7 dias em ordem', () => {
    expect(weekDaysISO('2026-06-08')).toEqual([
      '2026-06-08', '2026-06-09', '2026-06-10',
      '2026-06-11', '2026-06-12', '2026-06-13', '2026-06-14',
    ]);
  });

  it('weekEndISO é o sétimo dia, inclusive', () => {
    expect(weekEndISO('2026-06-08')).toBe('2026-06-14');
  });

  it('weekdayOfISO usa 0 para domingo', () => {
    expect(weekdayOfISO('2026-06-07')).toBe(0);
    expect(weekdayOfISO('2026-06-08')).toBe(1);
    expect(weekdayOfISO('2026-06-13')).toBe(6);
  });
});

describe('chave de armazenamento da semana (bug nº 2 das metas)', () => {
  it('data de ocorrência cai na segunda da semana dela', () => {
    expect(storageWeekOfDate('2026-06-10')).toBe('2026-06-08');
    expect(storageWeekOfDate('2026-06-14')).toBe('2026-06-08');
  });

  it('semana exibida que começa na segunda é ela mesma', () => {
    expect(storageWeekOfWeekStart('2026-06-08')).toBe('2026-06-08');
  });

  it('semana exibida que começa no domingo usa a segunda SEGUINTE, não a anterior', () => {
    // A semana-domingo 07/06–13/06 cobre 6 dos seus 7 dias na semana-segunda de 08/06.
    // Normalizar para 01/06 (a segunda anterior) jogaria o progresso uma semana atrás.
    expect(storageWeekOfWeekStart('2026-06-07')).toBe('2026-06-08');
  });

  it('a ocorrência de segunda a sábado da semana-domingo cai na mesma chave que ela', () => {
    const displayed = storageWeekOfWeekStart('2026-06-07');
    for (const d of ['2026-06-08', '2026-06-10', '2026-06-13']) {
      expect(storageWeekOfDate(d)).toBe(displayed);
    }
  });
});

describe('mês', () => {
  it('monthStartISO e monthEndISO', () => {
    expect(monthStartISO('2026-06')).toBe('2026-06-01');
    expect(monthEndISO('2026-06')).toBe('2026-06-30');
    expect(monthEndISO('2026-02')).toBe('2026-02-28');
    expect(monthEndISO('2028-02')).toBe('2028-02-29');
  });

  it('monthOfISO extrai YYYY-MM', () => {
    expect(monthOfISO('2026-06-10')).toBe('2026-06');
  });

  it('addMonths atravessa o ano nos dois sentidos', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-06', 0)).toBe('2026-06');
  });
});

describe('validação e intervalo', () => {
  it('aceita data válida e recusa data inexistente', () => {
    expect(isValidISODate('2026-06-10')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('2026-6-1')).toBe(false);
    expect(isValidISODate('10/06/2026')).toBe(false);
    expect(isValidISODate('')).toBe(false);
  });

  it('isWithin inclui as duas pontas', () => {
    expect(isWithin('2026-06-08', '2026-06-08', '2026-06-14')).toBe(true);
    expect(isWithin('2026-06-14', '2026-06-08', '2026-06-14')).toBe(true);
    expect(isWithin('2026-06-07', '2026-06-08', '2026-06-14')).toBe(false);
    expect(isWithin('2026-06-15', '2026-06-08', '2026-06-14')).toBe(false);
  });
});

describe('isoWeekNumber (web/src/lib/date.ts)', () => {
  // A função mora no front, mas a aritmética é a mesma de `@shared/dates` e o bug
  // que ela teve (semana "50.42857142857143" na tela) é exatamente do tipo que um
  // teste de data pega: resto de 3 dias dividido por 7.
  function isoWeekNumber(iso: string): number {
    const monday = mondayOfISO(iso);
    const isoYear = Number(addDaysISO(monday, 3).slice(0, 4));
    const week1Monday = mondayOfISO(`${isoYear}-01-04`);
    return 1 + diffDays(week1Monday, monday) / 7;
  }

  it('devolve sempre um inteiro', () => {
    for (let d = '2026-01-01'; d <= '2026-12-31'; d = addDaysISO(d, 1)) {
      expect(Number.isInteger(isoWeekNumber(d))).toBe(true);
    }
  });

  it('numera as semanas conhecidas de 2026', () => {
    expect(isoWeekNumber('2026-01-01')).toBe(1);
    expect(isoWeekNumber('2026-01-05')).toBe(2);
    expect(isoWeekNumber('2026-06-10')).toBe(24);
    expect(isoWeekNumber('2026-12-09')).toBe(50);
  });

  it('põe 31/12/2025 na semana 1 de 2026, como manda a ISO-8601', () => {
    expect(isoWeekNumber('2025-12-31')).toBe(1);
  });
});
