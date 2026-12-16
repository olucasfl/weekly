import crypto from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { agendaIdsOf } from '../agendas/access.js';
import { getWeekOccurrences } from '../week/week.service.js';
import { getExtraOccurrencesForUser } from '../tasks/tasks.service.js';
import { addDaysISO, mondayOfISO, todayISO } from '../../../../shared/src/dates.js';
import type { TaskLike } from '../../../../shared/src/recurrence.js';
import type { IcsOptions } from './integrations.service.js';

/**
 * O calendário por assinatura (I3).
 *
 * Emite **um `VEVENT` por ocorrência**, nunca `RRULE`. Traduzir o motor para RRULE
 * é onde mora o perigo — `biweekly` com âncora, `monthlyWeek: -1`, `yearly` — e é
 * exatamente o que o plano proíbe. Aqui o motor é *consumido*: `getWeekOccurrences`
 * expande a janela e cada ocorrência vira um evento solto, já resolvido.
 *
 * Custo: um arquivo maior (algumas centenas de linhas por trimestre). Para um
 * calendário de uma pessoa, isso não é problema nenhum — e nenhum cliente de
 * calendário vai interpretar uma regra de recorrência de um jeito diferente do
 * nosso, porque não há regra nenhuma para interpretar.
 */

/** Dobra em 75 octetos, como manda a RFC 5545 §3.1. Nem todo cliente tolera linha longa. */
function fold(line: string): string {
  if (Buffer.byteLength(line, 'utf8') <= 75) return line;
  const out: string[] = [];
  let current = '';
  for (const ch of line) {
    if (Buffer.byteLength(current + ch, 'utf8') > 74) {
      out.push(current);
      current = ' ';           // continuação começa com espaço
    }
    current += ch;
  }
  out.push(current);
  return out.join('\r\n');
}

/** `;` `,` `\` e quebra de linha têm significado no formato e precisam de escape. */
function esc(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function stamp(date: Date): string {
  return `${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
}

/** `2026-06-10` + `07:30` → `20260610T073000` (hora local, sem Z — ver VTIMEZONE abaixo). */
function localDateTime(date: string, time: string): string {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
}

function dateOnly(date: string): string {
  return date.replace(/-/g, '');
}

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number);
  const total = (h * 60 + m + minutes + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export type IcsOccurrence = {
  taskId: string;
  title: string;
  date: string;
  startTime: string;
  endTime?: string | null;
  categoryName?: string | null;
  notes?: string | null;
  allDay: boolean;
};

/**
 * Coleta as ocorrências da janela configurada.
 *
 * A janela é contada em semanas porque é assim que o motor pensa — pedir "12
 * semanas" e expandir 12 blocos de 7 dias evita qualquer conta de calendário aqui.
 */
export async function collectForIcs(
  userId: string,
  opts: IcsOptions,
  today = todayISO(),
): Promise<IcsOccurrence[]> {
  const from = mondayOfISO(addDaysISO(today, -7 * opts.weeksBehind));
  const to = addDaysISO(mondayOfISO(today), 7 * opts.weeksAhead - 1);

  // Agendas compartilhadas escolhidas — mas só as de que a pessoa AINDA é membro: sair de
  // uma agenda tem de parar de vazar os itens dela pelo link do calendário.
  const meusIds = await agendaIdsOf(userId);
  const escolhidas = Array.isArray(opts.sharedAgendas) ? opts.sharedAgendas.filter((a) => typeof a === 'string') : [];
  const compartilhadas = escolhidas.length > 0
    ? escolhidas.filter((a) => new Set<string>(meusIds).has(a))
    : [];
  const tasksRaw = await prisma.task.findMany({
    where: {
      OR: [
        { userId, inPersonal: true },
        ...(compartilhadas.length > 0 ? [{ agendas: { some: { agendaId: { in: compartilhadas } } } }] : []),
      ],
      active: true,
      archivedAt: null,
      ...(opts.includePaused ? {} : { pausedUntil: null }),
      ...(opts.scope === 'recurring' ? { type: 'RECURRING' } : {}),
      ...(opts.scope === 'scheduled' ? { type: 'SCHEDULED' } : {}),
      ...(opts.scope === 'categories' ? { categoryId: { in: opts.categoryIds } } : {}),
      ...(opts.includeHolidays ? {} : { externalSource: { not: 'holiday' } }),
    },
    include: { category: true },
  });
  // Categoria é de quem criou: o calendário não leva o nome da categoria alheia.
  const tasks = tasksRaw.map((t) => (t.userId === userId ? t : { ...t, categoryId: null, category: null }));

  const extras = await getExtraOccurrencesForUser(userId, from, to);
  const extraByTask = new Map<string, string[]>();
  for (const e of extras) {
    extraByTask.set(e.taskId, [...(extraByTask.get(e.taskId) ?? []), e.date]);
  }

  const taskLikes = tasks.map((t) => ({
    ...t,
    extraDays: extraByTask.get(t.id) ?? [],
  })) as unknown as TaskLike[];

  const occurrences = await getWeekOccurrences(userId, taskLikes, from, today, to);
  const byId = new Map(tasks.map((t) => [t.id, t]));

  return occurrences.map((o) => {
    const task = byId.get(o.taskId);
    return {
      taskId: o.taskId,
      title: o.title,
      date: o.date,
      startTime: o.startTime,
      endTime: o.endTime ?? null,
      categoryName: task?.category?.name ?? null,
      notes: task?.notes ?? null,
      // "Sem hora" no Weekly é a meia-noite: o formulário sempre grava um horário,
      // e 00:00 é o que sobra quando a pessoa não se importa com a hora.
      allDay: opts.untimedAsAllDay && o.startTime === '00:00',
    };
  });
}

/** O que vai no `SUMMARY`, conforme a privacidade escolhida. */
function summaryFor(o: IcsOccurrence, privacy: IcsOptions['privacy']): string {
  if (privacy === 'fixed') return 'Weekly';
  if (privacy === 'category') return o.categoryName ?? 'Weekly';
  return o.title;
}

/**
 * Monta o arquivo inteiro.
 *
 * Horários saem no fuso `tz` com `VTIMEZONE` declarado por referência (`TZID`), e
 * não em UTC: assim, se a pessoa viajar, o compromisso das 7h continua às 7h dela.
 */
export function buildIcs(
  occurrences: IcsOccurrence[],
  opts: IcsOptions,
  { tz, origin }: { tz: string; origin: string },
): string {
  const now = stamp(new Date());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Weekly//Agenda pessoal//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc('Weekly')}`,
    `X-WR-TIMEZONE:${tz}`,
    // Quanto tempo até o cliente buscar de novo. O iOS costuma ignorar e usar o
    // ritmo dele (~1h); Google e Outlook respeitam mais ou menos.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];

  for (const o of occurrences) {
    // O UID precisa ser estável entre buscas: se mudar, o cliente apaga e recria o
    // evento, e o usuário vê o calendário inteiro piscar a cada atualização.
    const uid = `${crypto.createHash('sha1').update(`${o.taskId}:${o.date}`).digest('hex')}@weekly`;

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uid}`);
    lines.push(`DTSTAMP:${now}`);

    if (o.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${dateOnly(o.date)}`);
      // Em evento de dia inteiro o DTEND é EXCLUSIVO: o dia seguinte.
      lines.push(`DTEND;VALUE=DATE:${dateOnly(addDaysISO(o.date, 1))}`);
    } else {
      const end = o.endTime || addMinutes(o.startTime, 30);
      lines.push(`DTSTART;TZID=${tz}:${localDateTime(o.date, o.startTime)}`);
      // Hora de fim menor que a de início quer dizer que o evento atravessa a
      // meia-noite; sem o +1 dia, o cliente mostra um evento de duração negativa.
      const endDate = end <= o.startTime ? addDaysISO(o.date, 1) : o.date;
      lines.push(`DTEND;TZID=${tz}:${localDateTime(endDate, end)}`);
    }

    lines.push(`SUMMARY:${esc(summaryFor(o, opts.privacy))}`);
    if (opts.privacy === 'title' && o.notes) lines.push(`DESCRIPTION:${esc(o.notes)}`);
    if (opts.privacy === 'title' && o.categoryName) {
      lines.push(`CATEGORIES:${esc(o.categoryName)}`);
    }
    lines.push(`URL:${origin}/dia/${o.date}`);
    lines.push('TRANSP:TRANSPARENT');

    // Desligado por padrão: com o push do Weekly ligado, o lembrete tocaria duas
    // vezes — uma pelo app, outra pelo calendário do sistema.
    if (opts.alarm && !o.allDay) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Weekly', 'TRIGGER:-PT15M', 'END:VALARM');
    }

    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
