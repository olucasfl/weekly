import { describe, expect, it } from 'vitest';
import { buildIcs, type IcsOccurrence } from './ics.service.js';
import { DEFAULTS, type IcsOptions } from './integrations.service.js';
import { holidaysForYear } from './holidays.service.js';

/**
 * O `.ics` e os feriados (Etapa 4).
 *
 * O que estes testes protegem não é "o arquivo existe": é que ele **não tem
 * RRULE**. Traduzir o motor de recorrência para regra de calendário é onde o
 * projeto quebraria — quinzenal com âncora, "última segunda do mês", anual — e por
 * isso o gerador emite um VEVENT por ocorrência, com o motor já expandido.
 * Se alguém um dia "otimizar" isso, o primeiro teste cai.
 */

const opts = DEFAULTS.ics as IcsOptions;
const ctx = { tz: 'America/Sao_Paulo', origin: 'https://weekly.app' };

function occ(over: Partial<IcsOccurrence> = {}): IcsOccurrence {
  return {
    taskId: 'task-1',
    title: 'Academia',
    date: '2026-06-10',
    startTime: '07:00',
    endTime: '08:00',
    categoryName: 'Saúde',
    notes: null,
    allDay: false,
    ...over,
  };
}

describe('buildIcs', () => {
  it('não emite RRULE nenhuma', () => {
    const ics = buildIcs([occ(), occ({ date: '2026-06-17' })], opts, ctx);
    expect(ics).not.toContain('RRULE');
    expect(ics).not.toContain('EXDATE');
    // Uma ocorrência, um evento.
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });

  it('abre e fecha o calendário, com CRLF', () => {
    const ics = buildIcs([occ()], opts, ctx);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    // A RFC 5545 pede CRLF; cliente nenhum reclama, mas alguns ignoram a linha.
    expect(ics).not.toMatch(/[^\r]\n/);
  });

  it('escreve a hora no fuso, não em UTC', () => {
    const ics = buildIcs([occ()], opts, ctx);
    // Com TZID, o compromisso das 7h continua às 7h se a pessoa viajar.
    expect(ics).toContain('DTSTART;TZID=America/Sao_Paulo:20260610T070000');
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20260610T080000');
  });

  it('dá 30 minutos a quem não tem hora de fim', () => {
    const ics = buildIcs([occ({ endTime: null })], opts, ctx);
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20260610T073000');
  });

  it('empurra para o dia seguinte quando o evento atravessa a meia-noite', () => {
    // 23:00 → 01:00. Sem o +1 dia, o cliente mostra duração negativa.
    const ics = buildIcs([occ({ startTime: '23:00', endTime: '01:00' })], opts, ctx);
    expect(ics).toContain('DTSTART;TZID=America/Sao_Paulo:20260610T230000');
    expect(ics).toContain('DTEND;TZID=America/Sao_Paulo:20260611T010000');
  });

  it('dia inteiro usa DATE, e o DTEND é o dia seguinte', () => {
    const ics = buildIcs([occ({ allDay: true })], opts, ctx);
    expect(ics).toContain('DTSTART;VALUE=DATE:20260610');
    // Em evento de dia inteiro o DTEND é EXCLUSIVO — sem isto o evento some.
    expect(ics).toContain('DTEND;VALUE=DATE:20260611');
  });

  it('o UID é estável entre buscas', () => {
    const a = buildIcs([occ()], opts, ctx);
    const b = buildIcs([occ()], opts, ctx);
    const uid = (s: string) => s.match(/UID:(\S+)/)![1];
    // UID instável faz o cliente apagar e recriar o evento a cada atualização, e
    // o calendário inteiro pisca na cara do usuário.
    expect(uid(a)).toBe(uid(b));
  });

  it('ocorrências diferentes do mesmo item têm UIDs diferentes', () => {
    const ics = buildIcs([occ(), occ({ date: '2026-06-17' })], opts, ctx);
    const uids = [...ics.matchAll(/UID:(\S+)/g)].map((m) => m[1]);
    expect(new Set(uids).size).toBe(2);
  });

  describe('privacidade', () => {
    it('`title` mostra o título, a categoria e a nota', () => {
      const ics = buildIcs([occ({ notes: 'levar garrafa' })], { ...opts, privacy: 'title' }, ctx);
      expect(ics).toContain('SUMMARY:Academia');
      expect(ics).toContain('CATEGORIES:Saúde');
      expect(ics).toContain('DESCRIPTION:levar garrafa');
    });

    it('`category` troca o título pela categoria e cala a nota', () => {
      const ics = buildIcs([occ({ notes: 'levar garrafa' })], { ...opts, privacy: 'category' }, ctx);
      expect(ics).toContain('SUMMARY:Saúde');
      expect(ics).not.toContain('Academia');
      // A nota é o campo mais íntimo: ela não escapa junto com o resto.
      expect(ics).not.toContain('garrafa');
    });

    it('`fixed` não deixa escapar nada', () => {
      const ics = buildIcs([occ({ notes: 'levar garrafa' })], { ...opts, privacy: 'fixed' }, ctx);
      expect(ics).toContain('SUMMARY:Weekly');
      expect(ics).not.toContain('Academia');
      expect(ics).not.toContain('Saúde');
      expect(ics).not.toContain('garrafa');
    });
  });

  it('não põe VALARM por padrão', () => {
    // Com o push do Weekly ligado, o alarme faria o lembrete tocar duas vezes.
    expect(buildIcs([occ()], opts, ctx)).not.toContain('VALARM');
    expect(buildIcs([occ()], { ...opts, alarm: true }, ctx)).toContain('BEGIN:VALARM');
  });

  it('escapa o que tem significado no formato', () => {
    const ics = buildIcs([occ({ title: 'Médico; levar RG, CPF\\e a carteirinha' })], opts, ctx);
    expect(ics).toContain('\;');
    expect(ics).toContain('\\,');
    expect(ics).toContain('\\\\');
  });

  it('dobra linha longa em continuação com espaço', () => {
    const ics = buildIcs([occ({ title: 'a'.repeat(200) })], opts, ctx);
    for (const line of ics.split('\r\n')) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
    }
    expect(ics).toMatch(/\r\n /);
  });

  it('aponta de volta para o dia no app', () => {
    expect(buildIcs([occ()], opts, ctx)).toContain('URL:https://weekly.app/dia/2026-06-10');
  });
});

describe('holidaysForYear', () => {
  it('traz os feriados nacionais de 2026', () => {
    const hs = holidaysForYear(2026, 'national');
    const dates = hs.map((h) => h.date);
    expect(dates).toContain('2026-01-01'); // Ano Novo
    expect(dates).toContain('2026-09-07'); // Independência
    expect(dates).toContain('2026-12-25'); // Natal
    expect(hs.every((h) => !h.optional)).toBe(true);
  });

  it('calcula as datas móveis, que dependem da Páscoa', () => {
    // Páscoa de 2026: 5 de abril. Sexta-feira Santa é 3 de abril.
    expect(holidaysForYear(2026, 'national').map((h) => h.date)).toContain('2026-04-03');
  });

  it('`national+optional` acrescenta os facultativos', () => {
    const only = holidaysForYear(2026, 'national');
    const both = holidaysForYear(2026, 'national+optional');
    expect(both.length).toBeGreaterThan(only.length);
    expect(both.some((h) => h.optional)).toBe(true);
  });

  it('deixa de fora data comemorativa sem folga', () => {
    // Dia das Mães e afins são `observance`: não são feriado, e entupiriam a agenda.
    const names = holidaysForYear(2026, 'national+optional').map((h) => h.name.toLowerCase());
    expect(names.some((n) => n.includes('mães'))).toBe(false);
  });

  it('não repete a mesma data duas vezes', () => {
    // A biblioteca devolve Carnaval em várias linhas (segunda, terça, véspera).
    const hs = holidaysForYear(2026, 'national+optional');
    const keys = hs.map((h) => `${h.date}:${h.optional}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('sai em ordem de data', () => {
    const dates = holidaysForYear(2026, 'national+optional').map((h) => h.date);
    expect([...dates].sort()).toEqual(dates);
  });
});

describe('feriados por estado e município', () => {
  it('o estado acrescenta feriados que o nacional não tem', () => {
    const nacional = holidaysForYear(2027, 'national');
    const comBahia = holidaysForYear(2027, 'national', { uf: 'BA' });
    expect(comBahia.length).toBeGreaterThan(nacional.length);
    expect(comBahia.some((h) => h.date === '2027-07-02')).toBe(true);
  });

  it('o município acrescenta sobre o estado', () => {
    const sp = holidaysForYear(2027, 'national', { uf: 'SP' });
    const capital = holidaysForYear(2027, 'national', { uf: 'SP', city: 'SP' });
    // Aniversário da cidade de São Paulo, 25 de janeiro.
    expect(capital.some((h) => h.date === '2027-01-25')).toBe(true);
    expect(sp.some((h) => h.date === '2027-01-25')).toBe(false);
  });

  /*
   * O risco real não é errar a sigla: é a pessoa escolher um lugar e receber
   * MENOS do que receberia sem escolher nada. Um construtor que não reconhece o
   * código devolve um objeto vazio, e o silêncio seria indistinguível de "seu
   * estado não tem feriado".
   */
  it('sigla desconhecida não derruba o nacional', () => {
    const nacional = holidaysForYear(2027, 'national');
    expect(holidaysForYear(2027, 'national', { uf: 'XX' })).toHaveLength(nacional.length);
    expect(holidaysForYear(2027, 'national', { uf: 'SP', city: 'Itu' }).length)
      .toBeGreaterThanOrEqual(nacional.length);
  });

  it('uma data nunca sai duas vezes — o externalId é por dia', () => {
    const todas = holidaysForYear(2027, 'national+optional', { uf: 'RJ', city: 'RJ' });
    const datas = todas.map((h) => h.date);
    expect(new Set(datas).size).toBe(datas.length);
  });
});

describe('feriados que a pessoa acrescenta', () => {
  const oito = [{ date: '12-08', name: 'Padroeira da cidade' }];

  it('8 de dezembro entra, e em todo ano pedido', () => {
    for (const ano of [2026, 2027, 2028]) {
      const r = holidaysForYear(ano, 'national', { custom: oito });
      const achado = r.find((h) => h.date === `${ano}-12-08`);
      expect(achado?.name).toBe('Padroeira da cidade');
      expect(achado?.optional).toBe(false);
    }
  });

  it('ganha da biblioteca quando cai na mesma data', () => {
    // 25 de dezembro é Natal na lib; o nome da pessoa prevalece.
    const r = holidaysForYear(2027, 'national', {
      custom: [{ date: '12-25', name: 'Natal, do meu jeito' }],
    });
    const natais = r.filter((h) => h.date === '2027-12-25');
    expect(natais).toHaveLength(1);
    expect(natais[0].name).toBe('Natal, do meu jeito');
  });

  /*
   * 31 de fevereiro não existe, e `new Date('2027-02-31')` não reclama: ele
   * rola para 3 de março. O feriado apareceria no dia errado, sem erro nenhum
   * na tela — o pior tipo de defeito.
   */
  it('data impossível é descartada, não rolada para o mês seguinte', () => {
    const r = holidaysForYear(2027, 'national', {
      custom: [{ date: '02-31', name: 'Não existe' }, { date: '13-01', name: 'Nem este' }],
    });
    expect(r.some((h) => h.name === 'Não existe')).toBe(false);
    expect(r.some((h) => h.name === 'Nem este')).toBe(false);
    expect(r.some((h) => h.date === '2027-03-03')).toBe(false);
  });

  it('29 de fevereiro entra só no ano bissexto', () => {
    const bissexto = [{ date: '02-29', name: 'Bissexto' }];
    expect(holidaysForYear(2028, 'national', { custom: bissexto })
      .some((h) => h.date === '2028-02-29')).toBe(true);
    expect(holidaysForYear(2027, 'national', { custom: bissexto })
      .some((h) => h.name === 'Bissexto')).toBe(false);
  });
});
