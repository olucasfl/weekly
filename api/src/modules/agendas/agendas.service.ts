/**
 * Agendas compartilhadas — criar, gerir pessoas, convite. Spec: docs/agendas-compartilhadas.md.
 *
 * Toda função começa pedindo permissão a `access.ts` (404 para quem não é membro).
 * Nada aqui compara papel à mão.
 */
import crypto from 'node:crypto';
import { notFound } from '../../lib/routes.js';
import { prisma } from '../../lib/prisma.js';
import { requireMember, requireRole, roleCan, wouldLeaveWithoutAdmin, type Role } from './access.js';
import { registrar } from './agendaLog.service.js';
import { actorOf } from './itemLog.js';

export const MAX_AGENDAS_CRIADAS = 10;
export const MAX_MEMBROS = 30;

const ROTULO: Record<Role, string> = {
  VIEW: 'Ver', PARTICIPATE: 'Participar', EDIT_ALL: 'Editar tudo', ADMIN: 'Admin',
};

function conflito(message: string) {
  return Object.assign(new Error(message), { statusCode: 409 });
}
function invalido(message: string) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

async function quem(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true } });
  return { id: userId, name: u?.name ?? 'Alguém' };
}

/* ─── a agenda ────────────────────────────────────────────────────────────── */

export async function listAgendas(userId: string) {
  const rows = await prisma.agendaMember.findMany({
    where: { userId },
    orderBy: { joinedAt: 'asc' },
    select: {
      role: true, notify: true,
      agenda: { select: { id: true, name: true, color: true, description: true, _count: { select: { members: true } } } },
    },
  });
  return rows.map((r) => ({
    id: r.agenda.id,
    name: r.agenda.name,
    color: r.agenda.color,
    description: r.agenda.description,
    role: r.role,
    notify: r.notify,
    memberCount: r.agenda._count.members,
  }));
}

export async function createAgenda(userId: string, input: { name: string; color: string; description?: string }) {
  const criadas = await prisma.agenda.count({ where: { createdById: userId } });
  if (criadas >= MAX_AGENDAS_CRIADAS) {
    throw conflito(`Você já criou ${MAX_AGENDAS_CRIADAS} agendas. Apague alguma que não use mais.`);
  }
  const agenda = await prisma.agenda.create({
    data: {
      name: input.name.trim(),
      color: input.color,
      description: input.description?.trim() ?? '',
      createdById: userId,
      members: { create: { userId, role: 'ADMIN' } },
    },
  });
  return { id: agenda.id, name: agenda.name, color: agenda.color, description: agenda.description, role: 'ADMIN' as Role, notify: true, memberCount: 1 };
}

export async function getAgenda(userId: string, agendaId: string) {
  const role = await requireMember(userId, agendaId);
  const a = await prisma.agenda.findUnique({
    where: { id: agendaId },
    select: { id: true, name: true, color: true, description: true, createdAt: true, _count: { select: { members: true } } },
  });
  if (!a) throw notFound('Agenda não encontrada');
  const me = await prisma.agendaMember.findUnique({ where: { agendaId_userId: { agendaId, userId } }, select: { notify: true } });
  return { id: a.id, name: a.name, color: a.color, description: a.description, createdAt: a.createdAt, role, notify: me?.notify ?? true, memberCount: a._count.members };
}

export async function updateAgenda(userId: string, agendaId: string, input: { name?: string; color?: string; description?: string }) {
  await requireRole(userId, agendaId, 'manage');
  const antes = await prisma.agenda.findUnique({ where: { id: agendaId }, select: { name: true, color: true, description: true } });
  if (!antes) throw notFound('Agenda não encontrada');
  const dados = {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.description !== undefined ? { description: input.description.trim() } : {}),
  };
  const depois = await prisma.agenda.update({ where: { id: agendaId }, data: dados });
  const changes: Record<string, { de: unknown; para: unknown }> = {};
  for (const k of Object.keys(dados) as (keyof typeof antes)[]) {
    if (antes[k] !== depois[k]) changes[k] = { de: antes[k], para: depois[k] };
  }
  if (Object.keys(changes).length > 0) {
    const actor = await quem(userId);
    await registrar({ agendaId, actor, action: 'agenda.editada', summary: `${actor.name} editou a agenda`, changes });
  }
  return { id: depois.id, name: depois.name, color: depois.color, description: depois.description };
}

/**
 * Apagar a agenda. O que estava SÓ nela some junto (um item sem agenda e fora da
 * Pessoal ficaria invisível para sempre); o que também está na Pessoal de alguém,
 * ou noutra agenda, continua lá. As metas da agenda saem por cascade.
 */
export async function deleteAgenda(userId: string, agendaId: string) {
  await requireRole(userId, agendaId, 'manage');
  await apagarItensSoDestaAgenda(agendaId);
  await prisma.agenda.delete({ where: { id: agendaId } });
  return { success: true };
}

async function apagarItensSoDestaAgenda(agendaId: string) {
  const doItens = await prisma.task.findMany({
    where: { inPersonal: false, agendas: { some: { agendaId } }, NOT: { agendas: { some: { agendaId: { not: agendaId } } } } },
    select: { id: true },
  });
  if (doItens.length > 0) await prisma.task.deleteMany({ where: { id: { in: doItens.map((t) => t.id) } } });
}

/* ─── pessoas ─────────────────────────────────────────────────────────────── */

/** Todo membro vê a lista; só o admin vê o e-mail (para saber quem é quem). */
export async function listMembers(userId: string, agendaId: string) {
  const role = await requireMember(userId, agendaId);
  const verEmail = roleCan(role, 'manage');
  const rows = await prisma.agendaMember.findMany({
    where: { agendaId },
    orderBy: { joinedAt: 'asc' },
    select: { userId: true, role: true, joinedAt: true, user: { select: { name: true, email: true } } },
  });
  return rows.map((m) => ({
    userId: m.userId,
    name: m.user.name,
    ...(verEmail ? { email: m.user.email } : {}),
    role: m.role,
    joinedAt: m.joinedAt,
    isMe: m.userId === userId,
  }));
}

export async function setMemberRole(userId: string, agendaId: string, targetId: string, role: Role) {
  await requireRole(userId, agendaId, 'manage');
  const alvo = await prisma.agendaMember.findUnique({
    where: { agendaId_userId: { agendaId, userId: targetId } },
    select: { role: true, user: { select: { name: true } } },
  });
  if (!alvo) throw notFound('Pessoa não encontrada nesta agenda');
  if (alvo.role === role) return { userId: targetId, role };
  if (alvo.role === 'ADMIN' && role !== 'ADMIN' && await wouldLeaveWithoutAdmin(agendaId, targetId)) {
    throw conflito('A agenda precisa de pelo menos um admin. Passe o cargo antes de rebaixar.');
  }
  await prisma.agendaMember.update({ where: { agendaId_userId: { agendaId, userId: targetId } }, data: { role } });
  const actor = await quem(userId);
  await registrar({
    agendaId, actor, action: 'pessoa.papel', targetUserId: targetId,
    summary: `${actor.name} mudou ${alvo.user.name} para "${ROTULO[role]}"`,
    changes: { role: { de: alvo.role, para: role } },
  });
  return { userId: targetId, role };
}

/** Cada um liga e desliga os próprios avisos; ninguém mexe nos dos outros. */
export async function setMyNotify(userId: string, agendaId: string, notify: boolean) {
  await requireMember(userId, agendaId);
  await prisma.agendaMember.update({ where: { agendaId_userId: { agendaId, userId } }, data: { notify } });
  return { notify };
}

export async function removeMember(userId: string, agendaId: string, targetId: string) {
  await requireRole(userId, agendaId, 'manage');
  if (targetId === userId) throw invalido('Para sair da agenda, use "Sair da agenda".');
  const alvo = await prisma.agendaMember.findUnique({
    where: { agendaId_userId: { agendaId, userId: targetId } },
    select: { user: { select: { name: true } } },
  });
  if (!alvo) throw notFound('Pessoa não encontrada nesta agenda');
  await prisma.agendaMember.delete({ where: { agendaId_userId: { agendaId, userId: targetId } } });
  const actor = await quem(userId);
  await registrar({ agendaId, actor, action: 'pessoa.removida', targetUserId: targetId, summary: `${actor.name} removeu ${alvo.user.name}` });
  return { success: true };
}

export async function leaveAgenda(userId: string, agendaId: string) {
  await requireMember(userId, agendaId);
  if (await wouldLeaveWithoutAdmin(agendaId, userId)) {
    throw conflito('Você é o único admin. Passe o cargo para outra pessoa antes de sair — ou apague a agenda.');
  }
  await prisma.agendaMember.delete({ where: { agendaId_userId: { agendaId, userId } } });
  const actor = await quem(userId);
  await registrar({ agendaId, actor, action: 'pessoa.saiu', summary: `${actor.name} saiu da agenda` });
  return { success: true };
}

/* ─── convite ─────────────────────────────────────────────────────────────── */

function novoCodigo() {
  return crypto.randomBytes(24).toString('base64url');
}

export async function getInvite(userId: string, agendaId: string) {
  await requireRole(userId, agendaId, 'manage');
  const inv = await prisma.agendaInvite.findUnique({ where: { agendaId }, select: { code: true, enabled: true, expiresAt: true } });
  return inv ?? { code: null, enabled: false, expiresAt: null };
}

/** Gera (ou gira) o link: o anterior morre na hora. */
export async function rotateInvite(userId: string, agendaId: string) {
  await requireRole(userId, agendaId, 'manage');
  const code = novoCodigo();
  const inv = await prisma.agendaInvite.upsert({
    where: { agendaId },
    create: { agendaId, code, enabled: true },
    update: { code, enabled: true },
    select: { code: true, enabled: true, expiresAt: true },
  });
  const actor = await quem(userId);
  await registrar({ agendaId, actor, action: 'agenda.convite', summary: `${actor.name} gerou um novo link de convite` });
  return inv;
}

export async function disableInvite(userId: string, agendaId: string) {
  await requireRole(userId, agendaId, 'manage');
  await prisma.agendaInvite.updateMany({ where: { agendaId }, data: { enabled: false } });
  const actor = await quem(userId);
  await registrar({ agendaId, actor, action: 'agenda.convite', summary: `${actor.name} desligou o link de convite` });
  return { enabled: false };
}

/** Convite vivo ou 404 — desligado, expirado e inexistente respondem igual. */
async function conviteValido(code: string) {
  const inv = await prisma.agendaInvite.findUnique({
    where: { code },
    select: {
      enabled: true, expiresAt: true, agendaId: true,
      agenda: { select: { name: true, color: true, createdBy: { select: { name: true } } } },
    },
  });
  if (!inv || !inv.enabled || (inv.expiresAt && inv.expiresAt < new Date())) {
    throw notFound('Convite inválido ou desligado');
  }
  return inv;
}

/** Público: o que se mostra a quem ainda nem tem conta. Nunca a lista de membros. */
export async function previewInvite(code: string) {
  const inv = await conviteValido(code);
  return { name: inv.agenda.name, color: inv.agenda.color, invitedBy: inv.agenda.createdBy?.name ?? null };
}

/** Entra como `VIEW`. Quem já é membro não perde o papel que tem. */
export async function acceptInvite(userId: string, code: string) {
  const inv = await conviteValido(code);
  const ja = await prisma.agendaMember.findUnique({
    where: { agendaId_userId: { agendaId: inv.agendaId, userId } },
    select: { role: true },
  });
  if (ja) return { agendaId: inv.agendaId, already: true };

  const total = await prisma.agendaMember.count({ where: { agendaId: inv.agendaId } });
  if (total >= MAX_MEMBROS) throw conflito('Esta agenda já está com o máximo de pessoas.');

  await prisma.agendaMember.create({ data: { agendaId: inv.agendaId, userId, role: 'VIEW' } });
  const actor = await quem(userId);
  await registrar({ agendaId: inv.agendaId, actor, action: 'pessoa.entrou', summary: `${actor.name} entrou pelo link (Ver)` });
  return { agendaId: inv.agendaId, already: false };
}

/* ─── conta apagada: o que fica ──────────────────────────────────────────── */

/**
 * Chamada ANTES de `user.delete`. Decisão #5 da spec: o que a pessoa criou numa agenda
 * compartilhada **fica**. `Task.userId` tem cascade, então cada item de agenda é
 * repassado ao admin mais antigo (e deixa de estar "na Pessoal" de quem saiu, que vai
 * embora). O que está só na Pessoal da pessoa some com ela, como sempre foi.
 *
 * Também garante que nenhuma agenda fique sem admin: se a pessoa era a única, o membro
 * mais antigo (de maior papel) assume; se não há mais ninguém, a agenda é apagada.
 */
export async function prepararExclusaoDeConta(userId: string) {
  const minhas = await prisma.agendaMember.findMany({ where: { userId }, select: { agendaId: true, role: true } });

  for (const { agendaId, role } of minhas) {
    const outros = await prisma.agendaMember.findMany({
      where: { agendaId, NOT: { userId } },
      orderBy: { joinedAt: 'asc' },
      select: { userId: true, role: true },
    });

    if (outros.length === 0) {
      await apagarItensSoDestaAgenda(agendaId);
      await prisma.agenda.delete({ where: { id: agendaId } });
      continue;
    }
    if (role === 'ADMIN' && !outros.some((o) => o.role === 'ADMIN')) {
      const ordem: Role[] = ['EDIT_ALL', 'PARTICIPATE', 'VIEW'];
      const herdeiro = ordem.flatMap((r) => outros.filter((o) => o.role === r))[0];
      await prisma.agendaMember.update({ where: { agendaId_userId: { agendaId, userId: herdeiro.userId } }, data: { role: 'ADMIN' } });
    }
  }

  // Itens meus que estão em alguma agenda: passam para o admin mais antigo da primeira delas.
  const itens = await prisma.task.findMany({
    where: { userId, agendas: { some: {} } },
    select: { id: true, agendas: { select: { agendaId: true } } },
  });
  for (const t of itens) {
    let novo: string | null = null;
    for (const { agendaId } of t.agendas) {
      const adm = await prisma.agendaMember.findFirst({
        where: { agendaId, role: 'ADMIN', NOT: { userId } },
        orderBy: { joinedAt: 'asc' },
        select: { userId: true },
      });
      if (adm) { novo = adm.userId; break; }
    }
    if (!novo) continue; // sem herdeiro em nenhuma agenda: some com a conta
    await prisma.task.update({ where: { id: t.id }, data: { userId: novo, inPersonal: false } });
    await prisma.completion.updateMany({ where: { taskId: t.id }, data: { userId: novo } });
    await prisma.taskStep.updateMany({ where: { taskId: t.id }, data: { userId: novo } });
    await prisma.extraOccurrence.updateMany({ where: { taskId: t.id }, data: { userId: novo } });
    await prisma.stepCompletion.updateMany({ where: { taskStep: { taskId: t.id } }, data: { userId: novo } });
  }
}


const MAX_TRAZER = 500;

/**
 * "Trazer itens de X para esta agenda": X é a Pessoal ou OUTRA agenda da pessoa. O item
 * continua sendo um só — passa a estar nas duas, e editar vale nas duas.
 *
 * Quem tem o que tirar: só o que a pessoa **pode editar** na origem. Isso impede de
 * vazar o conteúdo de uma agenda para outra: com "Participar" ela leva só o que ela
 * mesma criou; com "Editar tudo"/"Admin", qualquer item da origem; com "Ver", nada (403).
 * Id que não entra no filtro simplesmente não é trazido (nem avisa que existe).
 * Feriado (`readOnly`/externo) fica de fora. `taskIds: null` = todos os elegíveis (até 500).
 */
export async function trazerItens(userId: string, agendaId: string, de: string, taskIds: string[] | null) {
  await requireRole(userId, agendaId, 'create');
  if (de === agendaId) throw Object.assign(new Error('A origem é a própria agenda.'), { statusCode: 400 });

  let origem: Record<string, unknown>;
  let nomeOrigem = 'Pessoal';
  if (de === 'personal') {
    origem = { userId, inPersonal: true };
  } else {
    const papel = await requireMember(userId, de);                 // não-membro: 404
    if (!roleCan(papel, 'editOwn')) {
      throw Object.assign(new Error('Você só vê a agenda de origem; não dá para levar itens dela.'), { statusCode: 403 });
    }
    origem = { agendas: { some: { agendaId: de } }, ...(roleCan(papel, 'editAny') ? {} : { userId }) };
    nomeOrigem = (await prisma.agenda.findUnique({ where: { id: de }, select: { name: true } }))?.name ?? 'outra agenda';
  }

  const itens = await prisma.task.findMany({
    where: {
      ...origem, archivedAt: null, readOnly: false, externalSource: 'manual',
      NOT: { agendas: { some: { agendaId } } },
      ...(taskIds ? { id: { in: taskIds } } : {}),
    },
    select: { id: true, title: true },
    take: MAX_TRAZER,
  });
  if (itens.length === 0) return { count: 0 };
  await prisma.taskAgenda.createMany({ data: itens.map((i) => ({ taskId: i.id, agendaId })), skipDuplicates: true });
  const actor = await actorOf(userId);
  for (const i of itens) {
    await registrar({ agendaId, actor, action: 'item.agendas', summary: `trouxe "${i.title}" de ${nomeOrigem}`, taskId: i.id });
  }
  return { count: itens.length };
}
