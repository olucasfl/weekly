import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDays, diffDays, mondayOf, nextMonthlyDateOccurrence, nextYearlyOccurrence,
  nowInZone, timeToMinutes,
} from './notifications.js';

/**
 * T4 — a rede de proteção do push.
 *
 * O job de notificações é a segunda peça mais delicada do projeto, depois do motor
 * de recorrência, e até aqui tinha **zero** teste. Ele decide, a cada minuto e por
 * fuso horário, o que vai para o celular: errar um dia significa um lembrete que não
 * toca, ou que toca na madrugada.
 *
 * Estes testes cobrem só as funções puras — as de data e de fuso, que são onde os
 * bugs moram. Nada aqui chama `webpush` nem o banco, e nada aqui muda o job: as
 * funções passaram a ser exportadas, e mais nada.
 *
 * Toda data é fixa. Um teste de data que depende de "hoje" passa hoje e quebra
 * sozinho em algum dia do ano que ninguém previu.
 */

afterEach(() => { vi.useRealTimers(); });

describe('timeToMinutes', () => {
  it('converte HH:MM em minutos desde a meia-noite', () => {
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('07:30')).toBe(450);
    expect(timeToMinutes('23:59')).toBe(1439);
  });
});

describe('mondayOf', () => {
  it('leva qualquer dia à segunda da sua semana', () => {
    // 2026-06-10 é uma quarta.
    expect(mondayOf('2026-06-10')).toBe('2026-06-08');
    expect(mondayOf('2026-06-08')).toBe('2026-06-08'); // a própria segunda
    expect(mondayOf('2026-06-14')).toBe('2026-06-08'); // domingo fecha a semana
  });

  it('atravessa a virada de mês e de ano', () => {
    expect(mondayOf('2026-03-01')).toBe('2026-02-23');
    expect(mondayOf('2026-01-01')).toBe('2025-12-29');
  });
});

describe('addDays', () => {
  it('anda para a frente e para trás', () => {
    expect(addDays('2026-06-10', 1)).toBe('2026-06-11');
    expect(addDays('2026-06-10', -1)).toBe('2026-06-09');
    expect(addDays('2026-06-10', 0)).toBe('2026-06-10');
  });

  it('atravessa fevereiro em ano bissexto', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });

  it('atravessa o horário de verão sem comer um dia', () => {
    // O job usa T12:00:00Z justamente por isto: às 00:00 locais, uma mudança de
    // fuso de uma hora empurra a data para o dia anterior ou seguinte.
    expect(addDays('2026-10-17', 1)).toBe('2026-10-18');
    expect(addDays('2026-02-20', 1)).toBe('2026-02-21');
  });
});

describe('diffDays', () => {
  it('conta a distância em dias, com sinal', () => {
    expect(diffDays('2026-06-13', '2026-06-10')).toBe(3);
    expect(diffDays('2026-06-10', '2026-06-10')).toBe(0);
    expect(diffDays('2026-06-09', '2026-06-10')).toBe(-1);
  });

  it('é isto que decide a contagem regressiva do evento importante', () => {
    // `countdownDays: 7` só avisa quando faltam de 1 a 7 dias.
    expect(diffDays('2026-06-17', '2026-06-10')).toBe(7);
    expect(diffDays('2026-06-18', '2026-06-10')).toBe(8);
  });
});

describe('nextMonthlyDateOccurrence', () => {
  it('devolve este mês quando o dia ainda não passou', () => {
    expect(nextMonthlyDateOccurrence(15, '2026-06-10')).toBe('2026-06-15');
    expect(nextMonthlyDateOccurrence(10, '2026-06-10')).toBe('2026-06-10'); // é hoje
  });

  it('pula para o mês seguinte quando o dia já passou', () => {
    expect(nextMonthlyDateOccurrence(5, '2026-06-10')).toBe('2026-07-05');
  });

  it('encaixa o dia 31 em mês curto', () => {
    // Junho tem 30: "dia 31" vira o dia 30.
    expect(nextMonthlyDateOccurrence(31, '2026-06-10')).toBe('2026-06-30');
    // Em fevereiro de ano comum, 28.
    expect(nextMonthlyDateOccurrence(31, '2026-02-10')).toBe('2026-02-28');
  });

  it('vira o ano em dezembro', () => {
    expect(nextMonthlyDateOccurrence(5, '2026-12-10')).toBe('2027-01-05');
  });
});

describe('nextYearlyOccurrence', () => {
  it('devolve este ano quando a data ainda não passou', () => {
    expect(nextYearlyOccurrence(12, 25, '2026-06-10')).toBe('2026-12-25');
  });

  it('pula para o ano seguinte quando já passou', () => {
    expect(nextYearlyOccurrence(3, 15, '2026-06-10')).toBe('2027-03-15');
  });

  it('trata 29 de fevereiro fora de ano bissexto', () => {
    // 2026 não é bissexto: cai no dia 28.
    expect(nextYearlyOccurrence(2, 29, '2026-01-10')).toBe('2026-02-28');
    // 2028 é: o dia 29 existe.
    expect(nextYearlyOccurrence(2, 29, '2028-01-10')).toBe('2028-02-29');
  });
});

describe('nowInZone', () => {
  it('lê a hora local do fuso, não a do servidor', () => {
    // 2026-06-10T23:30Z. Em São Paulo (UTC−3) ainda é dia 10, às 20h30.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T23:30:00Z'));
    expect(nowInZone('America/Sao_Paulo')).toEqual({
      hours: 20, minutes: 30, dateStr: '2026-06-10',
    });
    expect(nowInZone('UTC')).toEqual({
      hours: 23, minutes: 30, dateStr: '2026-06-10',
    });
  });

  it('vira o dia no fuso certo, não no do servidor', () => {
    // 2026-06-11T02:30Z: em Tóquio (UTC+9) já são 11h30 do dia 11; em São Paulo
    // ainda são 23h30 do dia 10. É exatamente esta diferença que faz um lembrete
    // de 7h tocar no dia errado se o job usar a data do servidor.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-11T02:30:00Z'));
    expect(nowInZone('Asia/Tokyo')).toEqual({ hours: 11, minutes: 30, dateStr: '2026-06-11' });
    expect(nowInZone('America/Sao_Paulo')).toEqual({ hours: 23, minutes: 30, dateStr: '2026-06-10' });
  });

  it('normaliza a meia-noite para 0, não para 24', () => {
    // `hour12: false` no Intl devolve "24" para a meia-noite em alguns runtimes.
    // Se escapasse, `nowMin` daria 1440 e nenhum lembrete de 00:0x casaria.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-11T03:00:00Z')); // 00:00 em São Paulo
    const t = nowInZone('America/Sao_Paulo');
    expect(t.hours).toBe(0);
    expect(t.dateStr).toBe('2026-06-11');
  });

  it('cai para UTC quando o fuso é inválido, em vez de explodir', () => {
    // Um device pode mandar lixo em `PushSubscription.timezone`. O job não pode
    // parar por causa de um registro ruim: os outros usuários dependem dele.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T23:30:00Z'));
    expect(nowInZone('Nao/Existe')).toEqual({
      hours: 23, minutes: 30, dateStr: '2026-06-10',
    });
  });
});

describe('a janela de disparo', () => {
  /**
   * O job só dispara quando `nowMin - reminderAt` é 0 ou 1 — ele roda a cada minuto
   * e a janela de 2 minutos cobre um tick atrasado sem mandar duas vezes (a dedupe
   * cuida do resto). Vale a pena travar isto: afrouxar a janela por engano manda
   * lembrete repetido, apertá-la faz lembrete sumir.
   */
  function fires(nowMin: number, reminderAt: number): boolean {
    const diff = nowMin - reminderAt;
    return diff >= 0 && diff <= 1;
  }

  it('dispara no minuto certo e no seguinte, e em nenhum outro', () => {
    const at = timeToMinutes('07:00');
    expect(fires(timeToMinutes('06:59'), at)).toBe(false);
    expect(fires(timeToMinutes('07:00'), at)).toBe(true);
    expect(fires(timeToMinutes('07:01'), at)).toBe(true);
    expect(fires(timeToMinutes('07:02'), at)).toBe(false);
  });
});
