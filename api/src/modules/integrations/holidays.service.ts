import Holidays from 'date-holidays';
import { prisma } from '../../lib/prisma.js';
import { todayISO } from '../../../../shared/src/dates.js';
import type { HolidayOptions } from './integrations.service.js';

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

/** Estados e, onde a biblioteca tem, os municípios. Serve à tela de escolha. */
export function holidayPlaces() {
  const hd = new Holidays();
  const estados = hd.getStates('BR') ?? {};
  return Object.entries(estados)
    .map(([uf, nome]) => ({
      uf,
      nome: String(nome),
      cidades: Object.entries(hd.getRegions('BR', uf) ?? {})
        .map(([codigo, nomeCidade]) => ({ codigo, nome: String(nomeCidade) })),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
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
  place: { uf?: string | null; city?: string | null; custom?: { date: string; name: string }[] } = {},
): HolidayRow[] {
  // `new Holidays('BR', uf, city)` acumula: nacional + estadual + municipal. Uma
  // sigla que a biblioteca não conheça faria o construtor devolver um objeto sem
  // regra nenhuma — e o usuário ficaria SEM feriado, em vez de com menos. Por isso
  // cada nível só entra depois de confirmado, e o nacional é sempre o piso.
  const hd = new Holidays('BR');
  if (place.uf && KNOWN_UFS.has(place.uf)) {
    const comUf = new Holidays('BR', place.uf);
    if (comUf.getHolidays(year)?.length) {
      const cidades = comUf.getRegions('BR', place.uf) ?? {};
      if (place.city && Object.keys(cidades).includes(place.city)) {
        hd.init('BR', place.uf, place.city);
      } else {
        hd.init('BR', place.uf);
      }
    }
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
   * Os feriados que a pessoa acrescentou entram por último e GANHAM de qualquer
   * linha da biblioteca na mesma data.
   *
   * Quem digitou "8 de dezembro, Padroeira" sabe da sua cidade mais do que uma
   * base genérica — se as duas discordam, a pessoa está certa. E ganhar importa
   * na prática: sem isso, um feriado próprio que caísse sobre um ponto
   * facultativo nacional seria descartado pelo dedupe, e ele digitaria de novo
   * sem entender por que não aparece.
   */
  for (const c of place.custom ?? []) {
    const m = /^(\d{2})-(\d{2})$/.exec(c.date.trim());
    if (!m) continue;
    const mes = Number(m[1]);
    const dia = Number(m[2]);
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31) continue;
    const date = `${year}-${m[1]}-${m[2]}`;
    // 31/02 não existe: o Date normalizaria para março e o feriado apareceria
    // no dia errado, calado.
    const d = new Date(`${date}T12:00:00`);
    if (Number.isNaN(d.getTime()) || d.getUTCDate() !== dia) continue;

    const anterior = seen.get(date);
    if (anterior) out.splice(out.indexOf(anterior), 1);
    const linha = { date, name: c.name.trim() || 'Feriado', optional: false };
    seen.set(date, linha);
    out.push(linha);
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
