/**
 * A Atividade da agenda (spec §2.9).
 *
 * **Só inserção.** Este módulo exporta `registrar` e `listarAtividade` — e nada que
 * edite ou apague uma linha. É de propósito, e o teste confere a lista de exports:
 * o log vale porque ninguém, nem o admin, reescreve o que aconteceu.
 */
import { prisma } from '../../lib/prisma.js';
import { requireRole } from './access.js';

export type LogAction =
  // itens
  | 'item.criado' | 'item.editado' | 'item.apagado' | 'item.restaurado' | 'item.agendas'
  // marcações
  | 'marcacao.concluida' | 'marcacao.desfeita' | 'marcacao.pulada'
  // metas
  | 'meta.criada' | 'meta.editada' | 'meta.contagem' | 'meta.apagada'
  // pessoas
  | 'pessoa.entrou' | 'pessoa.papel' | 'pessoa.removida' | 'pessoa.saiu'
  // agenda
  | 'agenda.editada' | 'agenda.convite';

/**
 * Campos que são da PESSOA, não da agenda. Item na Igreja e na Pessoal da Ana: o log
 * da Igreja não pode contar a categoria nem o lembrete dela (os outros membros nem os
 * veem no item). Fica de fora de `changes`, sempre.
 */
export const CAMPOS_PESSOAIS = ['categoryId', 'category', 'reminder', 'reminderMin'] as const;

/** `{campo: {de, para}}` sem os campos pessoais. */
export function semCamposPessoais<T extends Record<string, unknown>>(changes: T | undefined | null) {
  if (!changes) return undefined;
  const limpo: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(changes)) {
    if (!(CAMPOS_PESSOAIS as readonly string[]).includes(k)) limpo[k] = v;
  }
  return Object.keys(limpo).length > 0 ? limpo : undefined;
}

export type Registro = {
  agendaId: string;
  actor: { id: string; name: string };
  action: LogAction;
  /** "app" (padrão) ou "mcp" — quando a IA da pessoa fez a ação. */
  via?: 'app' | 'mcp';
  summary: string;
  taskId?: string;
  goalId?: string;
  targetUserId?: string;
  changes?: Record<string, unknown>;
};

/** Grava UMA linha. Chamada pelos serviços, na mesma ação que muda o dado. */
export async function registrar(r: Registro) {
  return prisma.agendaLog.create({
    data: {
      agendaId: r.agendaId,
      actorId: r.actor.id,
      actorName: r.actor.name,
      via: r.via ?? 'app',
      action: r.action,
      taskId: r.taskId ?? null,
      goalId: r.goalId ?? null,
      targetUserId: r.targetUserId ?? null,
      summary: r.summary.slice(0, 300),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      changes: (semCamposPessoais(r.changes) ?? undefined) as any,
    },
  });
}

/** Um item em várias agendas: uma linha em cada (cada admin lê o log da sua). */
export async function registrarEmVarias(agendaIds: string[], r: Omit<Registro, 'agendaId'>) {
  for (const agendaId of new Set(agendaIds)) await registrar({ ...r, agendaId });
}

export type FiltroAtividade = {
  actorId?: string;
  action?: string;      // prefixo: "item", "marcacao", "pessoa"…
  de?: Date;
  ate?: Date;
  take?: number;
  before?: Date;        // paginação: linhas anteriores a este instante
};

/** Só o **admin** lê. Não-membro: 404. Membro sem ser admin: 403. */
export async function listarAtividade(userId: string, agendaId: string, f: FiltroAtividade = {}) {
  await requireRole(userId, agendaId, 'manage');
  const rows = await prisma.agendaLog.findMany({
    where: {
      agendaId,
      ...(f.actorId ? { actorId: f.actorId } : {}),
      ...(f.action ? { action: { startsWith: f.action } } : {}),
      createdAt: {
        ...(f.de ? { gte: f.de } : {}),
        ...(f.ate ? { lte: f.ate } : {}),
        ...(f.before ? { lt: f.before } : {}),
      },
    },
    orderBy: { createdAt: 'desc' },
    take: Math.min(f.take ?? 50, 100),
  });
  // `restauravel`: o item apagado ainda está apagado (senão o botão Restaurar não faz sentido).
  const apagados = rows.filter((r) => r.action === 'item.apagado' && r.taskId).map((r) => r.taskId!);
  const arquivados = apagados.length > 0
    ? new Set((await prisma.task.findMany({ where: { id: { in: apagados }, archivedAt: { not: null } }, select: { id: true } })).map((t) => t.id))
    : new Set<string>();
  return rows.map((r) => ({ ...r, restauravel: !!r.taskId && arquivados.has(r.taskId) }));
}

const CSV_MAX_LINHAS = 5000;

/** Uma célula de CSV: aspas dobradas, e `=`/`+`/`-`/`@` no começo viram texto (injeção de fórmula no Excel). */
function celula(v: unknown): string {
  let s = v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** A Atividade inteira em CSV (só o admin). Mais novas primeiro, até 5.000 linhas. */
export async function exportarAtividadeCsv(userId: string, agendaId: string): Promise<string> {
  await requireRole(userId, agendaId, 'manage');
  const rows = await prisma.agendaLog.findMany({
    where: { agendaId },
    orderBy: { createdAt: 'desc' },
    take: CSV_MAX_LINHAS,
  });
  const cab = ['quando', 'quem', 'via', 'acao', 'resumo', 'mudancas'];
  const linhas = rows.map((r) => [r.createdAt.toISOString(), r.actorName, r.via, r.action, r.summary, r.changes].map(celula).join(','));
  return [cab.map(celula).join(','), ...linhas].join('\r\n') + '\r\n';
}
