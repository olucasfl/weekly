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

export type HolidayRow = {
  date: string;
  name: string;
  optional: boolean;
};

/** Lê os feriados de um ano. `public` é feriado; `optional`/`bank` é facultativo. */
export function holidaysForYear(year: number, scope: HolidayOptions['scope']): HolidayRow[] {
  const hd = new Holidays('BR');
  const rows = hd.getHolidays(year) as { date: string; name: string; type: string }[];
  const out: HolidayRow[] = [];
  const seen = new Set<string>();

  for (const h of rows) {
    const date = h.date.slice(0, 10);
    const optional = h.type !== 'public';
    // `observance` é data comemorativa sem folga nenhuma (Dia das Mães): fora.
    if (h.type === 'observance') continue;
    if (optional && scope === 'national') continue;
    // A biblioteca devolve Carnaval em três linhas (segunda, terça e a véspera).
    // Uma por dia basta; a primeira que aparece para cada data ganha.
    const key = `${date}:${optional}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ date, name: h.name, optional });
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

  const wanted = years.flatMap((y) => holidaysForYear(y, opts.scope));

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
