import { describe, expect, it } from 'vitest';
import { buildIcs, type IcsOccurrence } from './ics.service.js';
import { DEFAULTS, type IcsOptions } from './integrations.service.js';
import { holidayCities, holidayPlaces, holidaysForYear } from './holidays.service.js';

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

/** Códigos do IBGE, não nomes: é o que a tabela e as opções guardam. */
const SAO_PAULO = 3550308;
const RIO = 3304557;
const RECIFE = 2611606;

describe('feriados por estado e município', () => {
  it('o estado acrescenta feriados que o nacional não tem', () => {
    const nacional = holidaysForYear(2027, 'national');
    const comBahia = holidaysForYear(2027, 'national', { uf: 'BA' });
    expect(comBahia.length).toBeGreaterThan(nacional.length);
    expect(comBahia.some((h) => h.date === '2027-07-02')).toBe(true);
  });

  it('o município acrescenta sobre o estado', () => {
    const sp = holidaysForYear(2027, 'national', { uf: 'SP' });
    const capital = holidaysForYear(2027, 'national', { uf: 'SP', ibge: SAO_PAULO });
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
    expect(holidaysForYear(2027, 'national', { uf: 'SP', ibge: 99 }).length)
      .toBeGreaterThanOrEqual(nacional.length);
  });

  it('uma data nunca sai duas vezes — o externalId é por dia', () => {
    const todas = holidaysForYear(2027, 'national+optional', { uf: 'RJ', ibge: RIO });
    const datas = todas.map((h) => h.date);
    expect(new Set(datas).size).toBe(datas.length);
  });

  /*
   * A armadilha da tabela derivada, e a razão de ela existir: unir 2024, 2025 e
   * 2026 fixaria Sexta-feira Santa e Corpus Christi em datas de anos passados.
   * São Paulo ganharia Paixão em 29/03 E em 03/04, as duas erradas, todo ano.
   * O gerador tira as móveis por data e por nome; este teste é a tranca.
   */
  it('a cidade não traz data móvel fixada', () => {
    const sp = holidaysForYear(2027, 'national', { uf: 'SP', ibge: SAO_PAULO });
    const municipais = sp.filter((h) => /sexta|corpus|carnaval|paix|cinzas/i.test(h.name));
    // A Páscoa de 2027 é 28/03; Paixão, 26/03. Nenhuma data de 2024 ou 2026.
    expect(municipais.every((h) => h.date !== '2027-03-29' && h.date !== '2027-04-03')).toBe(true);
  });

  /*
   * O caso que começou tudo: 8 de dezembro não existe em base nacional nenhuma,
   * e a `date-holidays` não o tem em escopo algum. 810 cidades o têm.
   */
  it('pega o 8 de dezembro de quem o tem', () => {
    const recife = holidaysForYear(2027, 'national', { uf: 'PE', ibge: RECIFE });
    expect(recife.some((h) => h.date === '2027-12-08')).toBe(true);
  });

  it('a mesma cidade vale para qualquer ano — a data é fixa', () => {
    for (const ano of [2027, 2028, 2031]) {
      const sp = holidaysForYear(ano, 'national', { uf: 'SP', ibge: SAO_PAULO });
      expect(sp.some((h) => h.date === `${ano}-01-25`)).toBe(true);
    }
  });

  /*
   * Mesmo medo de sempre: escolher um lugar e receber MENOS. Um código que a
   * tabela não conhece tem de ser silêncio sobre o estado, nunca um corte nele.
   */
  it('código fora da tabela não tira nada', () => {
    const sp = holidaysForYear(2027, 'national', { uf: 'SP' });
    expect(holidaysForYear(2027, 'national', { uf: 'SP', ibge: 1 })).toHaveLength(sp.length);
  });

  it('feriado nacional ganha do municipal no mesmo dia', () => {
    const comCidade = holidaysForYear(2027, 'national+optional', { uf: 'SP', ibge: SAO_PAULO });
    const datas = comCidade.map((h) => h.date);
    expect(new Set(datas).size).toBe(datas.length);
  });

  it('a lista de cidades marca quem tem feriado próprio', () => {
    const pe = holidayCities('PE');
    expect(pe.length).toBeGreaterThan(100);
    expect(pe.find((c) => c.id === RECIFE)?.temFeriado).toBe(true);
  });

  it('os estados vêm da biblioteca, com os 27', () => {
    expect(holidayPlaces()).toHaveLength(27);
  });
});

