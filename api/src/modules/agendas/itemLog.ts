/**
 * Ponte entre os serviços de item/marcação e o log da agenda.
 *
 * Só grava para as agendas **compartilhadas** do item (a Pessoal não tem log).
 * `via` vem de quem chamou: o MCP passa "mcp" e a Atividade mostra "via IA".
 */
import { prisma } from '../../lib/prisma.js';
import { registrarEmVarias, type LogAction } from './agendaLog.service.js';

export type Via = 'app' | 'mcp';

export async function actorOf(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  return { id: userId, name: u?.name || u?.email?.split('@')[0] || 'Alguém' };
}

export async function logItem(opts: {
  userId: string;
  agendaIds: string[];
  action: LogAction;
  summary: string;
  taskId: string;
  via?: Via;
  changes?: Record<string, unknown>;
}) {
  if (opts.agendaIds.length === 0) return;
  await registrarEmVarias(opts.agendaIds, {
    actor: await actorOf(opts.userId),
    action: opts.action,
    via: opts.via,
    summary: opts.summary,
    taskId: opts.taskId,
    changes: opts.changes,
  });
}

/** `{campo: {de, para}}` só do que mudou de verdade (comparação por JSON). */
export function diffCampos(antes: Record<string, unknown>, depois: Record<string, unknown>, campos: readonly string[]) {
  const out: Record<string, { de: unknown; para: unknown }> = {};
  for (const c of campos) {
    if (depois[c] === undefined) continue;
    if (JSON.stringify(antes[c] ?? null) !== JSON.stringify(depois[c] ?? null)) {
      out[c] = { de: antes[c] ?? null, para: depois[c] ?? null };
    }
  }
  return out;
}
