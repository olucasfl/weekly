/**
 * Fase 1: criar agenda, pessoas, convite, conta apagada. Banco simulado em memória —
 * só o que `agendas.service` usa. O que se prova é a REGRA, não o Prisma.
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Membro = { agendaId: string; userId: string; role: string; joinedAt: number; notify: boolean };
type Agenda = { id: string; name: string; color: string; description: string; createdById: string | null };
type Convite = { agendaId: string; code: string; enabled: boolean; expiresAt: Date | null };
type Tarefa = { id: string; userId: string; inPersonal: boolean; agendas: string[] };

const db = {
  users: { ana: 'Ana', pedro: 'Pedro', bia: 'Bia', zeca: 'Zeca' } as Record<string, string>,
  agendas: [] as Agenda[],
  membros: [] as Membro[],
  convites: [] as Convite[],
  tarefas: [] as Tarefa[],
  logs: [] as Record<string, unknown>[],
  repassados: [] as string[],
  seq: 0,
};
const tick = () => ++db.seq;

function reset() {
  db.agendas = [{ id: 'igreja', name: 'Igreja', color: '#112233', description: '', createdById: 'ana' }];
  db.membros = [
    { agendaId: 'igreja', userId: 'ana', role: 'ADMIN', joinedAt: 1, notify: true },
    { agendaId: 'igreja', userId: 'pedro', role: 'EDIT_ALL', joinedAt: 2, notify: true },
  ];
  db.convites = [{ agendaId: 'igreja', code: 'C'.repeat(32), enabled: true, expiresAt: null }];
  db.tarefas = [];
  db.logs = [];
  db.repassados = [];
}

const eq = (m: Membro, w: Record<string, unknown> = {}) =>
  (!w.userId || m.userId === w.userId)
  && (!w.agendaId || m.agendaId === w.agendaId)
  && (!w.role || m.role === w.role)
  && (!w.NOT || m.userId !== (w.NOT as { userId: string }).userId);

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.users[where.id] ? { id: where.id, name: db.users[where.id] } : null),
    },
    agenda: {
      count: vi.fn(async ({ where }: { where: { createdById: string } }) => db.agendas.filter((a) => a.createdById === where.createdById).length),
      create: vi.fn(async ({ data }: { data: Agenda & { members: { create: { userId: string; role: string } } } }) => {
        const a = { id: `ag${tick()}`, name: data.name, color: data.color, description: data.description, createdById: data.createdById };
        db.agendas.push(a);
        db.membros.push({ agendaId: a.id, userId: data.members.create.userId, role: data.members.create.role, joinedAt: tick(), notify: true });
        return a;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => db.agendas.find((a) => a.id === where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Agenda> }) =>
        Object.assign(db.agendas.find((a) => a.id === where.id)!, data)),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        db.agendas = db.agendas.filter((a) => a.id !== where.id);
        db.membros = db.membros.filter((m) => m.agendaId !== where.id);
        db.convites = db.convites.filter((c) => c.agendaId !== where.id);
      }),
    },
    agendaMember: {
      findUnique: vi.fn(async ({ where }: { where: { agendaId_userId: { agendaId: string; userId: string } } }) =>
        db.membros.find((m) => m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId)
          ? { ...db.membros.find((m) => m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId)!, user: { name: db.users[where.agendaId_userId.userId] } }
          : null),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        db.membros.filter((m) => eq(m, where)).sort((a, b) => a.joinedAt - b.joinedAt)
          .map((m) => ({ ...m, user: { name: db.users[m.userId], email: `${m.userId}@x.com` } }))),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) =>
        db.membros.filter((m) => eq(m, where)).sort((a, b) => a.joinedAt - b.joinedAt)[0] ?? null),
      count: vi.fn(async ({ where }: { where: { agendaId: string } }) => db.membros.filter((m) => m.agendaId === where.agendaId).length),
      create: vi.fn(async ({ data }: { data: { agendaId: string; userId: string; role: string } }) => {
        db.membros.push({ ...data, joinedAt: tick(), notify: true });
      }),
      update: vi.fn(async ({ where, data }: { where: { agendaId_userId: { agendaId: string; userId: string } }; data: Partial<Membro> }) => {
        Object.assign(db.membros.find((m) => m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId)!, data);
      }),
      delete: vi.fn(async ({ where }: { where: { agendaId_userId: { agendaId: string; userId: string } } }) => {
        db.membros = db.membros.filter((m) => !(m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId));
      }),
    },
    agendaInvite: {
      findUnique: vi.fn(async ({ where }: { where: { code?: string; agendaId?: string } }) => {
        const c = db.convites.find((x) => (where.code ? x.code === where.code : x.agendaId === where.agendaId));
        if (!c) return null;
        const a = db.agendas.find((x) => x.id === c.agendaId)!;
        return { ...c, agenda: { name: a.name, color: a.color, createdBy: a.createdById ? { name: db.users[a.createdById] } : null } };
      }),
      upsert: vi.fn(async ({ where, create, update }: { where: { agendaId: string }; create: Convite; update: Partial<Convite> }) => {
        const c = db.convites.find((x) => x.agendaId === where.agendaId);
        if (c) return Object.assign(c, update);
        db.convites.push({ ...create, expiresAt: null });
        return db.convites[db.convites.length - 1];
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { agendaId: string }; data: Partial<Convite> }) => {
        db.convites.filter((c) => c.agendaId === where.agendaId).forEach((c) => Object.assign(c, data));
      }),
    },
    agendaLog: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { db.logs.push(data); }) },
    task: {
      findMany: vi.fn(async ({ where }: { where: { userId?: string; inPersonal?: boolean } }) =>
        db.tarefas.filter((t) => (!where.userId || t.userId === where.userId) && t.agendas.length > 0 || false)
          .map((t) => ({ id: t.id, agendas: t.agendas.map((agendaId) => ({ agendaId })) }))),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<Tarefa> }) => {
        Object.assign(db.tarefas.find((t) => t.id === where.id)!, data);
        db.repassados.push(`${where.id}->${data.userId}`);
      }),
      deleteMany: vi.fn(async () => {}),
    },
    completion: { updateMany: vi.fn(async () => {}) },
    taskStep: { updateMany: vi.fn(async () => {}) },
    extraOccurrence: { updateMany: vi.fn(async () => {}) },
    stepCompletion: { updateMany: vi.fn(async () => {}) },
  },
}));

import * as svc from './agendas.service.js';

beforeEach(reset);
const COD = 'C'.repeat(32);
const papel = (a: string, u: string) => db.membros.find((m) => m.agendaId === a && m.userId === u)?.role;

describe('criar agenda', () => {
  it('quem cria vira admin', async () => {
    const a = await svc.createAgenda('bia', { name: ' Casal ', color: '#ff00aa' });
    expect(a).toMatchObject({ name: 'Casal', role: 'ADMIN', memberCount: 1 });
    expect(papel(a.id, 'bia')).toBe('ADMIN');
  });
  it('tem teto de agendas criadas por pessoa', async () => {
    for (let i = 0; i < svc.MAX_AGENDAS_CRIADAS; i++) await svc.createAgenda('zeca', { name: `a${i}`, color: '#000' });
    await expect(svc.createAgenda('zeca', { name: 'demais', color: '#000' })).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('só o admin gerencia; estranho nem sabe que existe', () => {
  it('estranho: 404 em tudo', async () => {
    await expect(svc.getAgenda('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.listMembers('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.updateAgenda('bia', 'igreja', { name: 'x' })).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.deleteAgenda('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.getInvite('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.rotateInvite('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.setMemberRole('bia', 'igreja', 'pedro', 'ADMIN')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.removeMember('bia', 'igreja', 'pedro')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.leaveAgenda('bia', 'igreja')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.setMyNotify('bia', 'igreja', false)).rejects.toMatchObject({ statusCode: 404 });
  });
  it('membro que não é admin: 403 (mesmo EDIT_ALL)', async () => {
    await expect(svc.updateAgenda('pedro', 'igreja', { name: 'x' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(svc.deleteAgenda('pedro', 'igreja')).rejects.toMatchObject({ statusCode: 403 });
    await expect(svc.rotateInvite('pedro', 'igreja')).rejects.toMatchObject({ statusCode: 403 });
    await expect(svc.setMemberRole('pedro', 'igreja', 'ana', 'VIEW')).rejects.toMatchObject({ statusCode: 403 });
    await expect(svc.removeMember('pedro', 'igreja', 'ana')).rejects.toMatchObject({ statusCode: 403 });
  });
  it('só o admin vê o e-mail das pessoas', async () => {
    const paraAdmin = await svc.listMembers('ana', 'igreja');
    const paraPedro = await svc.listMembers('pedro', 'igreja');
    expect(paraAdmin[0]).toHaveProperty('email');
    expect(paraPedro[0]).not.toHaveProperty('email');
  });
});

describe('convite', () => {
  it('a prévia mostra nome, cor e quem convidou — sem lista de membros', async () => {
    expect(await svc.previewInvite(COD)).toEqual({ name: 'Igreja', color: '#112233', invitedBy: 'Ana' });
  });
  it('código errado, desligado ou expirado: o mesmo 404', async () => {
    await expect(svc.previewInvite('X'.repeat(32))).rejects.toMatchObject({ statusCode: 404 });
    db.convites[0].enabled = false;
    await expect(svc.previewInvite(COD)).rejects.toMatchObject({ statusCode: 404 });
    db.convites[0].enabled = true;
    db.convites[0].expiresAt = new Date(Date.now() - 1000);
    await expect(svc.acceptInvite('bia', COD)).rejects.toMatchObject({ statusCode: 404 });
  });
  it('entra como VIEW e fica no log', async () => {
    expect(await svc.acceptInvite('bia', COD)).toEqual({ agendaId: 'igreja', already: false });
    expect(papel('igreja', 'bia')).toBe('VIEW');
    expect(db.logs.at(-1)).toMatchObject({ action: 'pessoa.entrou', actorName: 'Bia' });
  });
  it('quem já é membro não perde o papel que tem', async () => {
    expect(await svc.acceptInvite('pedro', COD)).toEqual({ agendaId: 'igreja', already: true });
    expect(papel('igreja', 'pedro')).toBe('EDIT_ALL');
  });
  it('respeita o máximo de pessoas', async () => {
    for (let i = 0; i < svc.MAX_MEMBROS; i++) db.membros.push({ agendaId: 'igreja', userId: `u${i}`, role: 'VIEW', joinedAt: 10 + i, notify: true });
    await expect(svc.acceptInvite('bia', COD)).rejects.toMatchObject({ statusCode: 409 });
  });
  it('gerar outro link mata o anterior', async () => {
    const novo = await svc.rotateInvite('ana', 'igreja');
    expect(novo.code).not.toBe(COD);
    await expect(svc.acceptInvite('bia', COD)).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.acceptInvite('bia', novo.code!)).resolves.toMatchObject({ already: false });
  });
  it('desligar o link impede novas entradas', async () => {
    await svc.disableInvite('ana', 'igreja');
    await expect(svc.acceptInvite('bia', COD)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('pessoas e o último admin', () => {
  it('admin muda o papel de alguém e fica no log', async () => {
    await svc.setMemberRole('ana', 'igreja', 'pedro', 'PARTICIPATE');
    expect(papel('igreja', 'pedro')).toBe('PARTICIPATE');
    expect(db.logs.at(-1)).toMatchObject({ action: 'pessoa.papel', targetUserId: 'pedro' });
  });
  it('o único admin não se rebaixa nem sai', async () => {
    await expect(svc.setMemberRole('ana', 'igreja', 'ana', 'EDIT_ALL')).rejects.toMatchObject({ statusCode: 409 });
    await expect(svc.leaveAgenda('ana', 'igreja')).rejects.toMatchObject({ statusCode: 409 });
  });
  it('passando o cargo, o antigo admin pode sair', async () => {
    await svc.setMemberRole('ana', 'igreja', 'pedro', 'ADMIN');
    await expect(svc.leaveAgenda('ana', 'igreja')).resolves.toEqual({ success: true });
    expect(papel('igreja', 'ana')).toBeUndefined();
  });
  it('remover a si mesmo pela rota de remover é recusado (para isso existe "sair")', async () => {
    await expect(svc.removeMember('ana', 'igreja', 'ana')).rejects.toMatchObject({ statusCode: 400 });
  });
  it('remover quem entrou: some e fica no log', async () => {
    await svc.removeMember('ana', 'igreja', 'pedro');
    expect(papel('igreja', 'pedro')).toBeUndefined();
    expect(db.logs.at(-1)).toMatchObject({ action: 'pessoa.removida' });
  });
  it('cada um liga e desliga só os próprios avisos', async () => {
    await svc.setMyNotify('pedro', 'igreja', false);
    expect(db.membros.find((m) => m.userId === 'pedro')!.notify).toBe(false);
    expect(db.membros.find((m) => m.userId === 'ana')!.notify).toBe(true);
  });
});

describe('conta apagada: o que fica', () => {
  it('o único admin sai da conta: o membro mais antigo de maior papel assume', async () => {
    db.membros.push({ agendaId: 'igreja', userId: 'bia', role: 'VIEW', joinedAt: 3, notify: true });
    await svc.prepararExclusaoDeConta('ana');
    expect(papel('igreja', 'pedro')).toBe('ADMIN');
    expect(papel('igreja', 'bia')).toBe('VIEW');
  });
  it('já havendo outro admin, ninguém é promovido', async () => {
    db.membros.find((m) => m.userId === 'pedro')!.role = 'ADMIN';
    db.membros.push({ agendaId: 'igreja', userId: 'bia', role: 'EDIT_ALL', joinedAt: 3, notify: true });
    await svc.prepararExclusaoDeConta('ana');
    expect(papel('igreja', 'bia')).toBe('EDIT_ALL');
  });
  it('os itens de agenda passam para o admin mais antigo e saem da Pessoal de quem foi', async () => {
    db.membros.find((m) => m.userId === 'pedro')!.role = 'ADMIN';
    db.tarefas = [
      { id: 'culto', userId: 'ana', inPersonal: true, agendas: ['igreja'] },
      { id: 'segredo', userId: 'ana', inPersonal: true, agendas: [] },
    ];
    await svc.prepararExclusaoDeConta('ana');
    expect(db.tarefas.find((t) => t.id === 'culto')).toMatchObject({ userId: 'pedro', inPersonal: false });
    expect(db.tarefas.find((t) => t.id === 'segredo')).toMatchObject({ userId: 'ana' });
  });
  it('sozinho na agenda: a agenda vai embora junto', async () => {
    db.membros = [db.membros[0]];
    await svc.prepararExclusaoDeConta('ana');
    expect(db.agendas.find((a) => a.id === 'igreja')).toBeUndefined();
  });
});
