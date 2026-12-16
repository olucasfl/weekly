import webpush from 'web-push';
import { prisma } from '../lib/prisma.js';
import { env } from '../env.js';
import { buildWeekOccurrences } from '../../../shared/src/recurrence.js';
import { copiasParaMembros, creditoDoItem } from './sharedPush.js';

/*
 * As funções puras abaixo são exportadas só para o teste (T4) poder chamá-las.
 *
 * Exportar não muda nada em tempo de execução, e é o único jeito de cobrir a peça
 * mais frágil do projeto depois do motor sem reescrever o job — que é justamente o
 * que o plano proíbe. O agendamento, a dedupe e o agrupamento por fuso continuam
 * exatamente como estavam.
 */

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00Z');
  const day = d.getUTCDay();
  const diff = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(futureDateStr: string, todayStr: string): number {
  const a = new Date(futureDateStr + 'T12:00:00Z');
  const b = new Date(todayStr + 'T12:00:00Z');
  return Math.round((a.getTime() - b.getTime()) / (86400 * 1000));
}

export function nextMonthlyDateOccurrence(day: number, todayStr: string): string {
  const today = new Date(todayStr + 'T12:00:00Z');
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const todayDay = today.getUTCDate();
  const daysThis = new Date(year, month + 1, 0).getDate();
  const effectiveThis = Math.min(day, daysThis);
  if (effectiveThis >= todayDay) {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(effectiveThis).padStart(2, '0')}`;
  }
  const nm = month + 1;
  const ny = nm === 12 ? year + 1 : year;
  const nmi = nm % 12;
  const daysNext = new Date(ny, nmi + 1, 0).getDate();
  return `${ny}-${String(nmi + 1).padStart(2, '0')}-${String(Math.min(day, daysNext)).padStart(2, '0')}`;
}

export function nextYearlyOccurrence(month: number, day: number, todayStr: string): string {
  const today = new Date(todayStr + 'T12:00:00Z');
  const year = today.getUTCFullYear();
  const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const effectDay = (month === 2 && day === 29 && !isLeap(year)) ? 28 : day;
  const thisYear = `${year}-${String(month).padStart(2, '0')}-${String(effectDay).padStart(2, '0')}`;
  if (thisYear >= todayStr) return thisYear;
  const ny = year + 1;
  const nextDay = (month === 2 && day === 29 && !isLeap(ny)) ? 28 : day;
  return `${ny}-${String(month).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
}

// Returns current {hours, minutes, dateStr} in the given IANA timezone
export function nowInZone(tz: string): { hours: number; minutes: number; dateStr: string } {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '0';
    const hours = parseInt(get('hour')) % 24; // normalize 24→0
    return {
      hours,
      minutes: parseInt(get('minute')),
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
    };
  } catch {
    return {
      hours: now.getUTCHours(),
      minutes: now.getUTCMinutes(),
      dateStr: now.toISOString().slice(0, 10),
    };
  }
}

// Tracks sent notifications to avoid duplicates within the same minute window.
// Values are absolute Date.now() timestamps (ms) — NOT a given user's local minute-of-day —
// so cleanup timing stays correct no matter which users' timezones get processed in a tick.
const sentThisMinute = new Map<string, number>();
const DEDUPE_TTL_MS = 5 * 60_000;

async function sendToSubs(
  subs: { endpoint: string; p256dh: string; auth: string }[],
  payload: string,
): Promise<void> {
  await Promise.allSettled(
    subs.map(sub =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
      ).catch(err => {
        console.error('[push] send failed:', err.message);
        if (err.statusCode === 410 || err.statusCode === 404) {
          prisma.pushSubscription.deleteMany({ where: { endpoint: sub.endpoint } }).catch(() => {});
        }
      }),
    ),
  );
}

export function startNotificationJob() {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    console.warn('[push] VAPID keys not set — push notifications disabled');
    return;
  }

  webpush.setVapidDetails(env.VAPID_EMAIL, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  console.log('[push] Notification job started');

  setInterval(async () => {
    try {
      // Load all active tasks that have reminder enabled OR are marked as important
      const tasks = await prisma.task.findMany({
        where: {
          active: true,
          deletedAt: null,
          // I6 (aditivo): item somente-leitura nunca manda push. Feriado chegando no
          // celular às 7h da manhã é notificação que ninguém pediu — e quem quiser
          // ser lembrado do Natal cria o item dele.
          readOnly: false,
          archivedAt: null,
          OR: [{ reminder: true }, { important: true }],
        },
        include: {
          user: { include: { pushSubscriptions: true } },
          extraOccurrences: { select: { date: true } },
          // Agendas compartilhadas: quem mais é avisado (membros que não desligaram o aviso).
          agendas: {
            select: {
              agenda: {
                select: {
                  name: true,
                  members: {
                    where: { notify: true },
                    select: { userId: true, user: { include: { pushSubscriptions: true } } },
                  },
                },
              },
            },
          },
        },
      });

      if (tasks.length === 0) return;

      // Ocorrências removidas de um dia específico (o "Só hoje" da Semana grava um
      // Completion com skipped=true) não podem notificar — o job só olhava a recorrência
      // e continuava avisando de um dia que o usuário já tinha apagado.
      const utcToday = new Date().toISOString().slice(0, 10);
      let maxOffset = 0;
      for (const t of tasks) {
        if (t.reminder && t.reminderMin >= 1440) maxOffset = Math.max(maxOffset, Math.floor(t.reminderMin / 1440));
        if (t.important && t.countdownDays) maxOffset = Math.max(maxOffset, t.countdownDays);
      }
      // Janela de ontem (fusos atrás do UTC) até o maior offset usado por lembrete de
      // dia/contagem regressiva + 1 (fusos à frente).
      const skippedRows = await prisma.completion.findMany({
        where: {
          skipped: true,
          taskId: { in: tasks.map((t) => t.id) },
          date: { gte: addDays(utcToday, -1), lte: addDays(utcToday, maxOffset + 1) },
        },
        select: { taskId: true, date: true },
      });
      const skipped = new Set(skippedRows.map((c) => `${c.taskId}:${c.date}`));

      // Group by userId so we run recurrence logic once per user
      const byUser = new Map<string, typeof tasks>();
      for (const t of tasks) {
        // Meu item numa agenda compartilhada: o aviso diz só a agenda (não preciso do meu nome).
        const nomeAgenda = (t.agendas ?? [])[0]?.agenda?.name;
        if (nomeAgenda) (t as unknown as { agendaNome?: string }).agendaNome = nomeAgenda;
        const list = byUser.get(t.userId) ?? [];
        list.push(t);
        byUser.set(t.userId, list);
        // Agenda compartilhada: cada outro membro recebe o item como se fosse dele.
        for (const copia of copiasParaMembros(t)) {
          const dele = byUser.get(copia.userId) ?? [];
          dele.push(copia as unknown as typeof t);
          byUser.set(copia.userId, dele);
        }
      }

      const nowMs = Date.now();
      // Clean stale dedupe entries once per tick, using an absolute timestamp — doing
      // this per-user with each user's own local minute-of-day was the bug: the map is
      // shared across everyone, so entries could be cleaned too early or too late
      // depending on whose timezone happened to run through this code that tick.
      for (const [key, sentAt] of sentThisMinute) {
        if (nowMs - sentAt > DEDUPE_TTL_MS) sentThisMinute.delete(key);
      }

      for (const [, userTasks] of byUser) {
        const subs = userTasks[0].user.pushSubscriptions;
        if (subs.length === 0) continue;

        // Group this user's devices by their own timezone — each device's reminders must
        // fire on ITS local time. Using only the first-registered device's timezone for
        // every device meant a second device in another timezone got reminders at the
        // wrong local hour.
        const subsByTz = new Map<string, typeof subs>();
        for (const sub of subs) {
          const tz = (sub as { timezone?: string }).timezone ?? 'UTC';
          const list = subsByTz.get(tz) ?? [];
          list.push(sub);
          subsByTz.set(tz, list);
        }

        // Build shared taskLikes for recurrence engine (timezone-independent)
        const taskLikes = userTasks.map(t => ({
          id: t.id,
          title: t.title,
          type: t.type as 'RECURRING' | 'SCHEDULED',
          weekdays: t.weekdays,
          date: t.date ?? undefined,
          endDate: t.endDate ?? undefined,
          startTime: t.startTime,
          endTime: t.endTime ?? undefined,
          reminder: t.reminder,
          reminderMin: t.reminderMin,
          active: t.active,
          recurrenceType: t.recurrenceType,
          biweeklyAnchor: t.biweeklyAnchor ?? undefined,
          monthlyDay: t.monthlyDay ?? undefined,
          monthlyWeekday: t.monthlyWeekday ?? undefined,
          monthlyWeek: t.monthlyWeek ?? undefined,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          yearlyMonth: (t as any).yearlyMonth ?? undefined,
          // Sem estes dois o job notificava rotina pausada e ignorava dia extra —
          // divergindo do que a tela da Semana mostra para o mesmo dia.
          pausedUntil: t.pausedUntil ?? undefined,
          extraDays: t.extraOccurrences.map((e) => e.date),
        }));

        for (const [tz, tzSubs] of subsByTz) {
          const { hours, minutes, dateStr } = nowInZone(tz);
          const nowMin = hours * 60 + minutes;

          // ── 1. Same-day reminders (reminderMin < 1440) ──────────────────
          const reminderTasks = userTasks.filter(t => t.reminder && t.reminderMin < 1440);
          if (reminderTasks.length > 0) {
            const todayOccs = buildWeekOccurrences(taskLikes, mondayOf(dateStr), dateStr);
            const todayTaskIds = new Set(
              todayOccs.filter(o => o.date === dateStr).map(o => o.task.id)
            );

            for (const task of reminderTasks) {
              if (!todayTaskIds.has(task.id)) continue;
              if (skipped.has(`${task.id}:${dateStr}`)) continue;

              const startMin = timeToMinutes(task.startTime);
              const reminderAt = startMin - task.reminderMin;
              if (reminderAt < 0) continue;

              const diff = nowMin - reminderAt;
              if (diff < 0 || diff > 1) continue;

              const dedupeKey = `${task.id}-${task.userId}-${dateStr}-${reminderAt}-${tz}`;
              if (sentThisMinute.has(dedupeKey)) continue;
              sentThisMinute.set(dedupeKey, nowMs);

              console.log(`[push] Reminder "${task.title}" (${task.startTime}, tz=${tz})`);
              // N4: mudança ADITIVA de um campo no payload. Não toca agendamento,
              // dedupe nem agrupamento por fuso — só diz ao service worker qual dia
              // abrir, para o lembrete levar à ocorrência em vez da semana atual.
              await sendToSubs(tzSubs, JSON.stringify({
                title: 'Weekly — lembrete',
                body: `${task.title} às ${task.startTime}${creditoDoItem(task as never)}`,
                url: `/dia/${dateStr}`,
              }));
            }
          }

          // ── 2. Day-level reminders (reminderMin >= 1440, e.g. 1 day before) ──
          const dayLevelTasks = userTasks.filter(t => t.reminder && t.reminderMin >= 1440);
          if (dayLevelTasks.length > 0) {
            // Group by reminderDays to call buildWeekOccurrences only once per unique offset
            const grouped = new Map<number, typeof dayLevelTasks>();
            for (const task of dayLevelTasks) {
              const days = Math.floor(task.reminderMin / 1440);
              grouped.set(days, [...(grouped.get(days) ?? []), task]);
            }

            for (const [reminderDays, tasks] of grouped) {
              const targetDate = addDays(dateStr, reminderDays);
              const futureOccs = buildWeekOccurrences(taskLikes, mondayOf(targetDate), dateStr);
              const futureTaskIds = new Set(
                futureOccs.filter(o => o.date === targetDate).map(o => o.task.id)
              );

              for (const task of tasks) {
                if (!futureTaskIds.has(task.id)) continue;
                if (skipped.has(`${task.id}:${targetDate}`)) continue;

                const startMin = timeToMinutes(task.startTime);
                const diff = nowMin - startMin;
                if (diff < 0 || diff > 1) continue;

                const dedupeKey = `day-${task.id}-${task.userId}-${dateStr}-${reminderDays}-${tz}`;
                if (sentThisMinute.has(dedupeKey)) continue;
                sentThisMinute.set(dedupeKey, nowMs);

                const timeLabel = reminderDays === 1
                  ? `amanhã às ${task.startTime}`
                  : `em ${reminderDays} dias às ${task.startTime}`;

                console.log(`[push] Day-level reminder "${task.title}" (in ${reminderDays} days, tz=${tz})`);
                await sendToSubs(tzSubs, JSON.stringify({
                  title: 'Weekly — lembrete',
                  body: `${task.title} ${timeLabel}${creditoDoItem(task as never)}`,
                  url: `/dia/${targetDate}`,
                }));
              }
            }
          }

          // ── 3. Countdown for important events ───────────────────────────
          for (const task of userTasks) {
            if (!task.important || !task.countdownDays) continue;

            let targetDate: string | null = null;
            if (task.type === 'SCHEDULED' && task.date) {
              targetDate = task.date;
            } else if (task.recurrenceType === 'monthly_date' && task.monthlyDay) {
              targetDate = nextMonthlyDateOccurrence(task.monthlyDay, dateStr);
            } else if (task.recurrenceType === 'yearly' && task.monthlyDay && (task as unknown as { yearlyMonth?: number }).yearlyMonth) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              targetDate = nextYearlyOccurrence((task as any).yearlyMonth, task.monthlyDay, dateStr);
            }
            if (!targetDate) continue;
            if (skipped.has(`${task.id}:${targetDate}`)) continue;

            const daysUntil = diffDays(targetDate, dateStr);
            if (daysUntil <= 0 || daysUntil > task.countdownDays) continue;

            const startMin = timeToMinutes(task.startTime);
            const diff = nowMin - startMin;
            if (diff < 0 || diff > 1) continue;

            const dedupeKey = `countdown-${task.id}-${dateStr}-${daysUntil}-${tz}`;
            if (sentThisMinute.has(dedupeKey)) continue;
            sentThisMinute.set(dedupeKey, nowMs);

            const body = (daysUntil === 1
              ? `falta 1 dia para ${task.title}`
              : `faltam ${daysUntil} dias para ${task.title}`) + creditoDoItem(task as never);

            console.log(`[push] Countdown "${task.title}" (${daysUntil} days left, tz=${tz})`);
            await sendToSubs(tzSubs, JSON.stringify({
              title: 'Weekly — evento importante ★',
              body,
              url: `/dia/${targetDate}`,
            }));
          }
        }
      }
    } catch (err) {
      console.error('[push] job error:', err);
    }
  }, 30_000);
}
