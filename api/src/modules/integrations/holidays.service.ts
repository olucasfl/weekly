import Holidays from 'date-holidays';
import { prisma } from '../../lib/prisma.js';
import { todayISO } from '../../../../shared/src/dates.js';
import type { HolidayOptions } from './integrations.service.js';
import { MUNICIPAL } from './data/municipal.data.js';
import { MUNICIPIOS } from './data/municipios.data.js';

/**
 * Feriados brasileiros (I5).
 *
 * Materializa cada feriado como uma `Task` comum — `type: SCHEDULED`,
 * `externalSource: 'holiday'`, `readOnly: true`, `reminder: false`. Nada de
 * caminho especial: o motor de recorrência não sabe que feriado existe, e por isso
 * não pode quebrar por causa dele. É só mais um evento pontual.
 *
 * A biblioteca `date-holidays` roda **offline**, com as regras embutidas — não há
 * chamada de rede, não há chave de API, e o cálculo de Carnaval e Corpus Christi
 * (que dependem da Páscoa) sai de graça.
 */

const CATEGORY_HOLIDAY = 'Feriado';
const CATEGORY_OPTIONAL = 'Ponto facultativo';

// Vermelho para feriado e âmbar para facultativo: os dois passam no contraste
// contra as duas superfícies, claro e escuro (ver scripts/check-contrast.mjs).
const COLOR_HOLIDAY = '#C73F23';
const COLOR_OPTIONAL = '#B07A07';

/**
 * As siglas que a `date-holidays` reconhece, lidas DELA, não digitadas aqui.
 * Uma lista à mão desencontra no dia em que a biblioteca for atualizada, e o
 * sintoma seria o pior possível: silêncio, com a pessoa achando que marcou o
 * estado e sem receber feriado estadual nenhum.
 */
const KNOWN_UFS = new Set(Object.keys(new Holidays().getStates('BR') ?? {}));

/** Os estados, para a tela de escolha. Lidos da biblioteca, não digitados. */
export function holidayPlaces() {
  const estados = new Holidays().getStates('BR') ?? {};
  return Object.entries(estados)
    .map(([uf, nome]) => ({ uf, nome: String(nome) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

/**
 * Os municípios de um estado, com a marca de quem tem feriado próprio na base.
 *
 * Vêm por estado e não todos de uma vez: 5.570 numa resposta só são 260 KB que
 * o celular baixa para escolher UMA cidade. Por estado, o maior (MG) tem 853.
 *
 * `temFeriado: false` é informação, não falha: a base cobre 3.828 dos 5.570, e
 * a tela precisa poder dizer "a sua cidade não está aqui" em vez de ligar a
 * opção e não mostrar nada, que é indistinguível de estar quebrado.
 */
export function holidayCities(uf: string) {
  return MUNICIPIOS
    .filter((m) => m.uf === uf)
    .map((m) => ({ id: m.id, nome: m.nome, temFeriado: MUNICIPAL[String(m.id)] !== undefined }));
}
export type HolidayRow = {
  date: string;
  name: string;
  optional: boolean;
};

/** Lê os feriados de um ano. `public` é feriado; `optional`/`bank` é facultativo. */
export function holidaysForYear(
  year: number,
  scope: HolidayOptions['scope'],
  place: { uf?: string | null; ibge?: number | null } = {},
): HolidayRow[] {
  // `new Holidays('BR', uf, city)` acumula: nacional + estadual + municipal. Uma
  // sigla que a biblioteca não conheça faria o construtor devolver um objeto sem
  // regra nenhuma — e o usuário ficaria SEM feriado, em vez de com menos. Por isso
  // cada nível só entra depois de confirmado, e o nacional é sempre o piso.
  const hd = new Holidays('BR');
  if (place.uf && KNOWN_UFS.has(place.uf)) {
    const comUf = new Holidays('BR', place.uf);
    if (comUf.getHolidays(year)?.length) hd.init('BR', place.uf);
  }
  const rows = hd.getHolidays(year) as { date: string; name: string; type: string }[];
  const out: HolidayRow[] = [];
  const seen = new Map<string, HolidayRow>();

  for (const h of rows) {
    const date = h.date.slice(0, 10);
    const optional = h.type !== 'public';
    // `observance` é data comemorativa sem folga nenhuma (Dia das Mães): fora.
    if (h.type === 'observance') continue;
    if (optional && scope === 'national') continue;
    // A biblioteca devolve Carnaval em três linhas (segunda, terça e a véspera).
    // Uma por dia basta; a primeira que aparece para cada data ganha.
    // UMA entrada por data. A chave de materialização é `BR:<data>`, então duas
    // linhas no mesmo dia (um feriado estadual que cai junto de um facultativo)
    // viravam duas Tasks com o mesmo `externalId` — a segunda sobrescrevia a
    // primeira em silêncio. Com estado e município ligados isso deixou de ser raro.
    // Feriado ganha de facultativo; entre dois iguais, o primeiro.
    const anterior = seen.get(date);
    if (anterior && (anterior.optional === optional || !anterior.optional)) continue;
    if (anterior) out.splice(out.indexOf(anterior), 1);
    const linha = { date, name: h.name, optional };
    seen.set(date, linha);
    out.push(linha);
  }

  /*
   * Os feriados da CIDADE, da tabela derivada (ver scripts/gen-holidays.mjs).
   *
   * Não saem da `date-holidays`: ela tem só 6 municípios do Brasil inteiro. A
   * tabela tem 3.828, com a data em `MM-DD` porque feriado municipal é fixo —
   * medido em três anos da base, não suposto.
   *
   * Entram por último e só onde o dia está livre: se a data já tem feriado
   * nacional ou estadual, aquele vale. Duas linhas no mesmo dia virariam duas
   * Tasks com o mesmo `externalId` e uma sobrescreveria a outra em silêncio.
   */
  if (place.ibge) {
    for (const entrada of MUNICIPAL[String(place.ibge)] ?? []) {
      const corte = entrada.indexOf('|');
      const date = `${year}-${entrada.slice(0, corte)}`;
      if (seen.has(date)) continue;
      const linha = { date, name: entrada.slice(corte + 1), optional: false };
      seen.set(date, linha);
      out.push(linha);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

async function ensureCategory(userId: string, name: string, color: string) {
  // `upsert` pelo índice único (userId, name) que a Etapa 6 criou — sem ele, religar
  // a integração criava uma categoria "Feriado" nova a cada vez.
  return prisma.category.upsert({
    where: { userId_name: { userId, name } },
    create: { userId, name, color },
    update: {},
  });
}

/**
 * Põe (ou atualiza) os feriados do usuário.
 *
 * Idempotente: a chave é `(userId, externalSource, externalId)`, com
 * `externalId = 'BR:<ano>-<mês>-<dia>'`. Rodar duas vezes no mesmo ano não duplica
 * nada, e rodar depois de o usuário trocar a opção acerta a lista.
 */
export async function syncHolidays(userId: string, opts: HolidayOptions, today = todayISO()) {
  const year = Number(today.slice(0, 4));
  const years = opts.years === 'current+next' ? [year, year + 1] : [year];

  const wanted = years.flatMap((y) => holidaysForYear(y, opts.scope, opts));

  const holidayCat = await ensureCategory(userId, CATEGORY_HOLIDAY, COLOR_HOLIDAY);
  const optionalCat = opts.scope === 'national+optional'
    ? await ensureCategory(userId, CATEGORY_OPTIONAL, COLOR_OPTIONAL)
    : null;

  const existing = await prisma.task.findMany({
    where: { userId, externalSource: 'holiday' },
    select: { id: true, externalId: true },
  });
  const byExternalId = new Map(existing.map((t) => [t.externalId, t.id]));
  const keep = new Set<string>();

  for (const h of wanted) {
    const externalId = `BR:${h.date}`;
    keep.add(externalId);
    const data = {
      title: h.name,
      type: 'SCHEDULED',
      weekdays: [],
      date: h.date,
      // Dia inteiro: 00:00 é como o resto do app representa "sem hora".
      startTime: '00:00',
      endTime: null,
      // Feriado nunca manda push. Quem quer ser lembrado do Natal cria o item dele.
      reminder: false,
      active: true,
      categoryId: h.optional && optionalCat ? optionalCat.id : holidayCat.id,
      readOnly: true,
      externalSource: 'holiday',
      externalId,
    };

    const id = byExternalId.get(externalId);
    if (id) await prisma.task.update({ where: { id }, data });
    else await prisma.task.create({ data: { ...data, userId } });
  }

  // O que sobrou é de um ano que saiu da janela, ou de um escopo que mudou
  // (desligar os facultativos). Sai de verdade: é dado que o app criou sozinho,
  // nunca algo que a pessoa escreveu.
  const stale = existing.filter((t) => t.externalId && !keep.has(t.externalId)).map((t) => t.id);
  if (stale.length > 0) await prisma.task.deleteMany({ where: { id: { in: stale }, userId } });

  return { added: wanted.length, removed: stale.length };
}

/**
 * Remove os feriados.
 *
 * As categorias ficam: podem ter sido usadas em metas ou em itens da pessoa, e
 * apagá-las levaria junto a cor e a ligação. Quem chama decide se pergunta.
 */
export async function removeHolidays(userId: string, alsoCategories: boolean) {
  const { count } = await prisma.task.deleteMany({ where: { userId, externalSource: 'holiday' } });
  if (alsoCategories) {
    await prisma.category.deleteMany({
      where: { userId, name: { in: [CATEGORY_HOLIDAY, CATEGORY_OPTIONAL] } },
    });
  }
  return { removed: count };
}
