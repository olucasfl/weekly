import { prisma } from '../../lib/prisma.js';
import { getWeekOccurrences } from '../week/week.service.js';
import { agendaIdsOf } from '../agendas/access.js';
import { getExtraOccurrencesForTasks } from '../tasks/tasks.service.js';
import { computeStreak } from '../dashboard/dashboard.service.js';
import { diffDays, todayISO } from '../../../../shared/src/dates.js';
import type { TaskLike } from '../../../../shared/src/recurrence.js';

/**
 * O JSON do widget (W1).
 *
 * Um PWA não dá widget de tela inicial em iOS nem em Android — isso é limite da
 * plataforma, não escolha nossa. O caminho que funciona sem app nativo e sem conta
 * de desenvolvedor é um endpoint pequeno que o Scriptable (iOS) ou o KWGT (Android)
 * busca e desenha. Daí o formato: **campos estáveis e poucos**, porque quem os
 * consome é uma fórmula de widget, não um app que dá para atualizar junto.
 *
 * Somente leitura. Marcar feito do widget seria Nível 3 (app nativo), que está
 * fora do escopo.
 */
export type WidgetPayload = {
  generatedAt: string;
  date: string;
  /** `0`–`100`. */
  percent: number;
  done: number;
  total: number;
  streak: number;
  /** O próximo item ainda não feito de hoje, se houver. */
  next: { title: string; time: string; category: string | null } | null;
  items: { title: string; time: string; done: boolean; category: string | null }[];
  /** Eventos importantes à frente, com quantos dias faltam. */
  countdowns: { title: string; date: string; daysLeft: number }[];
};

export async function buildWidgetPayload(
  userId: string,
  today = todayISO(),
  now = new Date(),
  /** Agendas compartilhadas escolhidas (opção `sharedAgendas`); só valem as que a pessoa ainda integra. */
  sharedAgendas: string[] = [],
): Promise<WidgetPayload> {
  const meus = sharedAgendas.length > 0 ? new Set(await agendaIdsOf(userId)) : new Set<string>();
  const incluidas = sharedAgendas.filter((a) => typeof a === 'string' && meus.has(a));
  const tasksRaw = await prisma.task.findMany({
    where: {
      OR: [
        { userId, inPersonal: true },
        ...(incluidas.length > 0 ? [{ agendas: { some: { agendaId: { in: incluidas } } } }] : []),
      ],
      active: true,
      archivedAt: null,
    },
    include: { category: true },
  });
  // Categoria é de quem criou: item de outra pessoa chega sem ela (o widget não vaza a categoria alheia).
  const tasks = tasksRaw.map((t) => (t.userId === userId ? t : { ...t, categoryId: null, category: null }));

  const extras = await getExtraOccurrencesForTasks(tasks.map((t) => t.id), today, today);
  const extraByTask = new Map<string, string[]>();
  for (const e of extras) {
    extraByTask.set(e.taskId, [...(extraByTask.get(e.taskId) ?? []), e.date]);
  }

  const taskLikes = tasks.map((t) => ({
    ...t,
    extraDays: extraByTask.get(t.id) ?? [],
  })) as unknown as TaskLike[];

  // Uma semana expandida, recortada no dia: o motor trabalha em blocos de 7 dias.
  const week = await getWeekOccurrences(userId, taskLikes, today, today);
  const dayItems = week
    .filter((o) => o.date === today)
    // I6: item somente-leitura (feriado) não conta no progresso do dia. Ele não é
    // uma coisa que você faz; mostrá-lo como pendente baixaria o percentual sozinho.
    .filter((o) => !tasks.find((t) => t.id === o.taskId)?.readOnly)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const done = dayItems.filter((o) => o.done).length;
  const total = dayItems.length;
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const next = dayItems.find((o) => !o.done && o.startTime >= nowHHMM)
    ?? dayItems.find((o) => !o.done)
    ?? null;

  const countdowns = tasks
    .filter((t) => t.userId === userId && t.important && t.countdownDays && t.date && t.date >= today)
    .map((t) => ({ title: t.title, date: t.date!, daysLeft: diffDays(today, t.date!) }))
    .filter((c) => c.daysLeft <= 365)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 3);

  return {
    generatedAt: new Date().toISOString(),
    date: today,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
    done,
    total,
    streak: await computeStreak(userId, today),
    next: next ? { title: next.title, time: next.startTime, category: next.category?.name ?? null } : null,
    items: dayItems.slice(0, 12).map((o) => ({
      title: o.title,
      time: o.startTime,
      done: o.done,
      category: o.category?.name ?? null,
    })),
    countdowns,
  };
}
