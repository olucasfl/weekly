import { prisma } from '../../lib/prisma.js';
import { buildWeekOccurrences, type TaskLike } from '../../../../shared/src/recurrence.js';
import { addDaysISO, mondayOfISO, todayISO } from '../../../../shared/src/dates.js';

/**
 * Streak e mapa do ano **por rotina** (F7).
 *
 * O streak global já existia e responde "fui constante?". Este responde "fui
 * constante *nisto*?" — que é a pergunta que faz alguém não largar a academia na
 * terceira semana. São contas diferentes: no global, um dia com qualquer pendência
 * quebra tudo; aqui só contam os dias em que **esta** rotina caía.
 *
 * Dia pulado **não quebra** a sequência, e também não a soma: ele é transparente.
 * Pular é uma decisão ("hoje não"), não um fracasso — se quebrasse, ninguém
 * usaria o botão de pular, e o dado viraria mentira.
 */

export type ItemStats = {
  taskId: string;
  /** Sequência atual, em dias de ocorrência (não em dias de calendário). */
  streak: number;
  /** A maior que já houve, para ter o que bater. */
  best: number;
  /** Quantas ocorrências caíram nos últimos 365 dias, e quantas foram feitas. */
  total: number;
  done: number;
  /** Um ponto por ocorrência do último ano, em ordem. Alimenta o heatmap. */
  days: { date: string; state: 'done' | 'skip' | 'miss' }[];
};

/**
 * Expande um ano de ocorrências de uma rotina e cruza com o que foi marcado.
 *
 * Chama o motor em blocos de 7 dias, como o resto do projeto — ele é a única
 * fonte de verdade sobre que dia uma regra cai, e reimplementar isso aqui é
 * exatamente o erro que esta refatoração existe para não cometer.
 */
export async function getItemStats(
  userId: string,
  taskId: string,
  today = todayISO(),
): Promise<ItemStats | null> {
  const task = await prisma.task.findFirst({ where: { id: taskId, userId } });
  if (!task) return null;

  const from = mondayOfISO(addDaysISO(today, -364));
  const extras = await prisma.extraOccurrence.findMany({
    where: { userId, taskId, date: { gte: from, lte: today } },
    select: { date: true },
  });

  const taskLike = {
    ...task,
    date: task.date ?? undefined,
    endDate: task.endDate ?? undefined,
    endTime: task.endTime ?? undefined,
    deletedAt: task.deletedAt ?? undefined,
    pausedUntil: task.pausedUntil ?? undefined,
    recurrenceType: task.recurrenceType ?? undefined,
    biweeklyAnchor: task.biweeklyAnchor ?? undefined,
    monthlyDay: task.monthlyDay ?? undefined,
    monthlyWeekday: task.monthlyWeekday ?? undefined,
    monthlyWeek: task.monthlyWeek ?? undefined,
    yearlyMonth: task.yearlyMonth ?? undefined,
    extraDays: extras.map((e) => e.date),
  } as unknown as TaskLike;

  const dates = new Set<string>();
  for (let block = from; block <= today; block = addDaysISO(block, 7)) {
    for (const occ of buildWeekOccurrences([taskLike], block, today)) {
      // Só o passado e o hoje: o futuro não foi feito nem deixado de fazer.
      if (occ.date >= from && occ.date <= today) dates.add(occ.date);
    }
  }
  for (const e of extras) if (e.date <= today) dates.add(e.date);

  const ordered = [...dates].sort();
  if (ordered.length === 0) {
    return { taskId, streak: 0, best: 0, total: 0, done: 0, days: [] };
  }

  const completions = await prisma.completion.findMany({
    where: { userId, taskId, date: { gte: from, lte: today } },
    select: { date: true, done: true, skipped: true },
  });
  const byDate = new Map(completions.map((c) => [c.date, c]));

  const days = ordered.map((date) => {
    const c = byDate.get(date);
    const state: 'done' | 'skip' | 'miss' = c?.done ? 'done' : c?.skipped ? 'skip' : 'miss';
    return { date, state };
  });

  let best = 0;
  let run = 0;
  for (const d of days) {
    if (d.state === 'done') { run += 1; best = Math.max(best, run); }
    // Pulado é transparente: não soma e não quebra.
    else if (d.state === 'miss') run = 0;
  }

  // A sequência atual é a de trás para a frente. Hoje ainda pendente não conta
  // como falha — o dia não acabou, e zerar o streak às 7h da manhã seria cruel.
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const d = days[i];
    if (d.date === today && d.state !== 'done') continue;
    if (d.state === 'done') streak += 1;
    else if (d.state === 'skip') continue;
    else break;
  }

  return {
    taskId,
    streak,
    best,
    total: days.length,
    done: days.filter((d) => d.state === 'done').length,
    days,
  };
}
