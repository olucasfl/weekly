import { describe, expect, it } from 'vitest';
import { parseNaturalInput, describeParsed } from '../../../../shared/src/naturalInput.js';

/**
 * O parser de linguagem natural (F1) tem teste desde o primeiro commit porque o risco
 * dele é **errar em silêncio**: uma data mal lida vira uma rotina no dia errado sem
 * nenhum sinal. O outro lado da mitigação é a interface, que nunca salva direto — ela
 * preenche o formulário e a pessoa confirma.
 *
 * `today` é sempre explícito: 2026-06-10, uma quarta-feira.
 */
const TODAY = '2026-06-10';
const DAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const p = (s: string) => parseNaturalInput(s, TODAY);

describe('o caso do plano', () => {
  it('"academia terça 7h toda semana"', () => {
    const r = p('academia terça 7h toda semana');
    expect(r.title).toBe('academia');
    expect(r.type).toBe('RECURRING');
    expect(r.recurrenceType).toBe('weekly');
    expect(r.weekdays).toEqual([2]);
    expect(r.startTime).toBe('07:00');
  });
});

describe('hora', () => {
  it('lê 7h, 7:30, 19h30 e às 8', () => {
    expect(p('corrida 7h').startTime).toBe('07:00');
    expect(p('corrida 7:30').startTime).toBe('07:30');
    expect(p('corrida 19h30').startTime).toBe('19:30');
    expect(p('corrida às 8h').startTime).toBe('08:00');
  });

  it('lê meio-dia e meia-noite', () => {
    expect(p('almoço meio-dia').startTime).toBe('12:00');
    expect(p('virada meia-noite').startTime).toBe('00:00');
  });

  it('lê intervalo', () => {
    const r = p('reunião das 14h às 15h30');
    expect(r.startTime).toBe('14:00');
    expect(r.endTime).toBe('15:30');
    expect(r.title).toBe('reunião');
  });

  it('não confunde número grande com hora', () => {
    // 45 não é hora válida; fica no título.
    expect(p('correr 45').startTime).toBeUndefined();
    expect(p('correr 45').title).toBe('correr 45');
  });
});

describe('dias da semana', () => {
  it('aceita abreviação e vários dias', () => {
    expect(p('corrida seg qua sex 6h').weekdays).toEqual([1, 3, 5]);
  });

  it('aceita nome inteiro com -feira', () => {
    expect(p('reunião quinta-feira').weekdays).toEqual([4]);
  });

  it('"fim de semana" vira sábado e domingo', () => {
    expect(p('passeio fim de semana').weekdays).toEqual([0, 6]);
  });

  it('"dias úteis" vira segunda a sexta', () => {
    expect(p('trabalho dias úteis 9h').weekdays).toEqual([1, 2, 3, 4, 5]);
  });

  it('dia da semana solto já faz virar rotina semanal', () => {
    const r = p('academia terça');
    expect(r.type).toBe('RECURRING');
    expect(r.recurrenceType).toBe('weekly');
  });
});

describe('frequência', () => {
  it('quinzenal', () => {
    expect(p('terapia quinzenal terça 15h').recurrenceType).toBe('biweekly');
    expect(p('terapia a cada 15 dias').recurrenceType).toBe('biweekly');
  });

  it('todo dia vira semanal com os 7 dias', () => {
    const r = p('remédio todo dia 8h');
    expect(r.recurrenceType).toBe('weekly');
    expect(r.weekdays).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(r.title).toBe('remédio');
  });

  it('"todo dia 5" é mensal no dia 5, não diário', () => {
    const r = p('pagar aluguel todo dia 5');
    expect(r.recurrenceType).toBe('monthly_date');
    expect(r.monthlyDay).toBe(5);
    expect(r.weekdays).toEqual([]);
    expect(r.title).toBe('pagar aluguel');
  });

  it('mensal sem dia usa o dia de hoje', () => {
    expect(p('revisar contas todo mês').monthlyDay).toBe(10);
  });

  it('anual com mês por extenso', () => {
    const r = p('aniversário da Ana 20 de março todo ano');
    expect(r.recurrenceType).toBe('yearly');
    expect(r.monthlyDay).toBe(20);
    expect(r.yearlyMonth).toBe(3);
    expect(r.title).toBe('aniversário da Ana');
  });
});

describe('datas', () => {
  it('hoje, amanhã, depois de amanhã, ontem', () => {
    expect(p('consulta hoje').date).toBe('2026-06-10');
    expect(p('consulta amanhã').date).toBe('2026-06-11');
    expect(p('consulta depois de amanhã').date).toBe('2026-06-12');
    expect(p('consulta ontem').date).toBe('2026-06-09');
  });

  it('data numérica sem ano usa a próxima ocorrência', () => {
    expect(p('dentista 20/06').date).toBe('2026-06-20');
    // janeiro já passou em junho: é o ano que vem.
    expect(p('dentista 10/01').date).toBe('2027-01-10');
  });

  it('data numérica com ano', () => {
    expect(p('viagem 03/02/2028').date).toBe('2028-02-03');
    expect(p('viagem 03/02/28').date).toBe('2028-02-03');
  });

  it('data por extenso', () => {
    expect(p('prova 15 de setembro').date).toBe('2026-09-15');
  });

  it('data inexistente não vira data', () => {
    expect(p('nada 31/02').date).toBeUndefined();
  });

  it('data torna o item agendado, não recorrente', () => {
    expect(p('consulta amanhã 10h').type).toBe('SCHEDULED');
  });
});

describe('título', () => {
  it('sobra só o que não foi reconhecido', () => {
    expect(p('levar o cachorro no veterinário 20/06 15h').title)
      .toBe('levar o cachorro no veterinário');
  });

  it('texto sem nada reconhecível fica inteiro', () => {
    const r = p('ligar para a vó');
    expect(r.title).toBe('ligar para a vó');
    expect(r.type).toBe('SCHEDULED');
    expect(r.date).toBeUndefined();
    expect(r.startTime).toBeUndefined();
  });

  it('não deixa preposição órfã no fim', () => {
    expect(p('reunião de quarta').title).toBe('reunião');
  });

  it('entrada vazia não quebra', () => {
    const r = p('');
    expect(r.title).toBe('');
    expect(r.type).toBe('SCHEDULED');
  });
});

describe('importante', () => {
  it('marca a flag e tira a palavra do título', () => {
    const r = p('entregar relatório importante amanhã');
    expect(r.important).toBe(true);
    expect(r.title).toBe('entregar relatório');
  });
});

describe('o que o parser diz que entendeu', () => {
  it('resume em uma linha', () => {
    // O título abre o resumo: é onde o parser mais erra, então é o que a pessoa mais
    // precisa conferir antes de confirmar.
    expect(describeParsed(p('academia terça 7h toda semana'), DAYS))
      .toBe('academia · Semanal · ter · 07:00');
    expect(describeParsed(p('consulta amanhã 10h'), DAYS))
      .toBe('consulta · 11/06 · 10:00');
    expect(describeParsed(p('pagar aluguel todo dia 5'), DAYS))
      .toBe('pagar aluguel · Mensal · dia 5');
  });

  it('lista os trechos consumidos', () => {
    const r = p('academia terça 7h toda semana');
    expect(r.matched.map((m) => m.kind)).toContain('dia-da-semana');
    expect(r.matched.map((m) => m.kind)).toContain('hora');
    expect(r.matched.map((m) => m.kind)).toContain('repetição');
  });
});

/**
 * Formatos que o parser NÃO entendia, e os três erros que ele cometia calado.
 *
 * Os três primeiros `describe` são regressão de bug, não cobertura nova: cada um
 * gravava um valor errado sem reclamar, que é a pior espécie.
 */
describe('parseNaturalInput — hora em qualquer formato', () => {
  const HOJE = '2026-12-10';
  const formas: [string, string][] = [
    ['academia 15h', '15:00'],
    ['academia 15:00', '15:00'],
    ['academia as 15 horas', '15:00'],
    ['academia às 15hs', '15:00'],
    ['academia 15h30', '15:30'],
    ['academia 15:30', '15:30'],
    ['reunião meio-dia', '12:00'],
    ['plantão meia-noite', '00:00'],
  ];

  for (const [frase, hora] of formas) {
    it(`"${frase}" → ${hora}`, () => {
      const p = parseNaturalInput(frase, HOJE);
      expect(p.startTime).toBe(hora);
      // O título nunca fica com pedaço da hora dentro.
      expect(p.title).not.toMatch(/\d/);
    });
  }

  it('"3 da tarde" é 15:00, não 03:00', () => {
    const p = parseNaturalInput('almoço 3 da tarde', HOJE);
    expect(p.startTime).toBe('15:00');
    expect(p.title).toBe('almoço');
  });

  it('"6 da manhã" não leva turno', () => {
    expect(parseNaturalInput('corrida 6 da manhã', HOJE).startTime).toBe('06:00');
  });

  it('"9 da noite" é 21:00', () => {
    expect(parseNaturalInput('estudar 9 da noite', HOJE).startTime).toBe('21:00');
  });

  it('período sem hora vira palpite, e não sobra no título', () => {
    const p = parseNaturalInput('limpar a casa todo sábado de manhã', HOJE);
    expect(p.startTime).toBe('08:00');
    expect(p.title).toBe('limpar a casa');
  });
});

describe('parseNaturalInput — a data vem antes da hora', () => {
  const HOJE = '2026-12-10';

  it('"dia 20 as 9h" não vira das 20:00 às 09:00', () => {
    const p = parseNaturalInput('dentista dia 20 as 9h', HOJE);
    expect(p.startTime).toBe('09:00');
    expect(p.endTime).toBeUndefined();
    expect(p.date).toBe('2026-12-20');
    expect(p.title).toBe('dentista');
  });

  it('"15/01 às 8h" não vira das 01:00 às 08:00', () => {
    const p = parseNaturalInput('médico 15/01 às 8h', HOJE);
    expect(p.startTime).toBe('08:00');
    expect(p.endTime).toBeUndefined();
    expect(p.date).toBe('2027-01-15');
    expect(p.title).toBe('médico');
  });

  it('"dia 5" que já passou no mês cai no mês seguinte', () => {
    expect(parseNaturalInput('dentista dia 5', '2026-12-10').date).toBe('2027-01-05');
  });

  it('"todo dia 5" continua sendo regra mensal, não data', () => {
    const p = parseNaturalInput('pagar aluguel todo dia 5', HOJE);
    expect(p.recurrenceType).toBe('monthly_date');
    expect(p.monthlyDay).toBe(5);
    expect(p.date).toBeUndefined();
  });
});

describe('parseNaturalInput — mensal por dia-da-semana', () => {
  const HOJE = '2026-12-10';

  it('"toda primeira segunda do mês"', () => {
    const p = parseNaturalInput('reunião toda primeira segunda do mês', HOJE);
    expect(p.recurrenceType).toBe('monthly_weekday');
    expect(p.monthlyWeek).toBe(1);
    expect(p.monthlyWeekday).toBe(1);
    expect(p.weekdays).toEqual([]);
    expect(p.title).toBe('reunião');
  });

  it('"última sexta do mês" usa -1, como o motor espera', () => {
    const p = parseNaturalInput('retrospectiva última sexta do mês', HOJE);
    expect(p.monthlyWeek).toBe(-1);
    expect(p.monthlyWeekday).toBe(5);
  });
});

describe('parseNaturalInput — sobras no título', () => {
  const HOJE = '2026-12-10';

  it('o "e" entre dois dias não fica pendurado', () => {
    const p = parseNaturalInput('inglês segunda e quarta das 19h às 20h30', HOJE);
    expect(p.title).toBe('inglês');
    expect(p.weekdays).toEqual([1, 3]);
    expect(p.endTime).toBe('20:30');
  });

  it('a pontuação de "importante:" não vira o título', () => {
    const p = parseNaturalInput('importante: prova sexta 8h', HOJE);
    expect(p.title).toBe('prova');
    expect(p.important).toBe(true);
  });
});

describe('parseNaturalInput — quinzenal sempre sai válido', () => {
  const HOJE = '2026-12-10'; // quinta

  it('"a cada 15 dias" sem dia usa o de hoje, senão a API recusa', () => {
    const p = parseNaturalInput('terapia a cada 15 dias as 10h', HOJE);
    expect(p.recurrenceType).toBe('biweekly');
    expect(p.weekdays).toEqual([4]);
  });

  it('a frase inteira do pedido', () => {
    const p = parseNaturalInput('hoje academia as 15h a cada 15 dias', HOJE);
    expect(p.title).toBe('academia');
    expect(p.startTime).toBe('15:00');
    expect(p.recurrenceType).toBe('biweekly');
    expect(p.weekdays).toEqual([4]);
    expect(p.date).toBe('2026-12-10');
  });
});

/**
 * Datas relativas com número (F1, dez/2026).
 *
 * Antes disto, "trabalho daqui 2 dias as 15h" criava um item CHAMADO "trabalho
 * daqui 2 dias", sem data nenhuma. A hora era lida, o que tornava o estrago
 * discreto: parecia que tinha funcionado.
 *
 * TODAY é quarta, 10/06/2026.
 */
describe('daqui a N dias, semanas, meses', () => {
  it('"trabalho daqui 2 dias as 15h" — o caso que o usuário reportou', () => {
    const r = p('trabalho daqui 2 dias as 15h');
    expect(r.title).toBe('trabalho');
    expect(r.date).toBe('2026-06-12');
    expect(r.startTime).toBe('15:00');
  });

  it('aceita "daqui a", "em" e "dentro de" com o mesmo sentido', () => {
    for (const frase of ['x daqui a 3 dias', 'x em 3 dias', 'x dentro de 3 dias']) {
      expect(p(frase).date, frase).toBe('2026-06-13');
    }
  });

  it('conta número por extenso', () => {
    expect(p('prova daqui a tres dias').date).toBe('2026-06-13');
    expect(p('prova daqui a três dias').date).toBe('2026-06-13');
    expect(p('prova em duas semanas').date).toBe('2026-06-24');
  });

  it('semanas são 7 dias, meses são meses', () => {
    expect(p('x daqui 2 semanas').date).toBe('2026-06-24');
    expect(p('x daqui 2 meses').date).toBe('2026-08-10');
    expect(p('x daqui 1 ano').date).toBe('2027-06-10');
  });

  it('"semana que vem" é a segunda da semana seguinte, não hoje+7', () => {
    // De quarta 10/06, hoje+7 seria quarta 17/06. Quem diz "semana que vem"
    // está apontando para a SEMANA, e ela começa na segunda, 15/06.
    expect(p('reunião semana que vem').date).toBe('2026-06-15');
    expect(p('reunião na próxima semana').date).toBe('2026-06-15');
  });

  it('"mês que vem" e "ano que vem"', () => {
    expect(p('x mês que vem').date).toBe('2026-07-10');
    expect(p('x próximo mês').date).toBe('2026-07-10');
    expect(p('x ano que vem').date).toBe('2027-06-10');
  });

  it('o trecho inteiro sai do título', () => {
    expect(p('dentista daqui a 10 dias as 9h').title).toBe('dentista');
    expect(p('viagem no próximo mês').title).toBe('viagem');
    expect(p('entrega em 15 dias').title).toBe('entrega');
  });

  it('NÃO rouba o "15 dias" do quinzenal — é o que o prefixo protege', () => {
    const r = p('academia a cada 15 dias segunda 7h');
    expect(r.recurrenceType).toBe('biweekly');
    expect(r.date).toBeUndefined();
    expect(r.title).toBe('academia');
  });

  it('mês curto gruda no último dia, em vez de transbordar', () => {
    // 31/01 + 1 mês é 28/02. O Date do JS daria 03/03 calado.
    expect(parseNaturalInput('x daqui 1 mes', '2026-01-31').date).toBe('2026-02-28');
    expect(parseNaturalInput('x daqui 1 mes', '2028-01-31').date).toBe('2028-02-29');
  });
});
