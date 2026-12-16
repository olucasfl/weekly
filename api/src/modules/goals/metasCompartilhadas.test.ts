/** Metas de agenda compartilhada (Fase 3): papel, contador único, sem categoria, log. */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Papel = 'VIEW' | 'PARTICIPATE' | 'EDIT_ALL' | 'ADMIN';
const db = {
  membros: [] as { agendaId: string; userId: string; role: Papel }[],
  metas: [] as { id: string; userId: string; agendaId: string | null; title: string; target: number }[],
  logs: [] as { action: string; goalId?: string | null }[],
  sqls: [] as unknown[][],
};

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    agendaMember: {
      findUnique: vi.fn(async ({ where }: { where: { agendaId_userId: { agendaId: string; userId: string } } }) =>
        db.membros.find((m) => m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId) ?? null),
    },
    user: { findUnique: vi.fn(async () => ({ name: 'Fulano', email: 'f@x.y' })) },
    goal: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => db.metas.find((g) => g.id === where.id) ?? null),
      create: vi.fn(async ({ data }: { data: { userId: string; agendaId: string | null; title: string; target: number; categoryId: string | null } }) => {
        const g = { id: `g${db.metas.length}`, ...data };
        db.metas.push(g);
        return g;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => { db.metas = db.metas.filter((g) => g.id !== where.id); }),
    },
    agendaLog: { create: vi.fn(async ({ data }: { data: { action: string; goalId?: string } }) => { db.logs.push(data); return data; }) },
    category: { findFirst: vi.fn(async () => null) },
    $executeRaw: vi.fn(async (...a: unknown[]) => { db.sqls.push(a); }),
  },
}));

const { createGoal, updateGoalProgress, deleteGoal } = await import('./goals.service.js');

beforeEach(() => {
  db.membros = [
    { agendaId: 'igreja', userId: 'ana', role: 'ADMIN' },
    { agendaId: 'igreja', userId: 'maria', role: 'PARTICIPATE' },
    { agendaId: 'igreja', userId: 'joao', role: 'VIEW' },
  ];
  db.metas = [{ id: 'meta', userId: 'ana', agendaId: 'igreja', title: 'Ensaios', target: 4 }];
  db.logs = [];
  db.sqls = [];
});

describe('metas de agenda compartilhada', () => {
  it('quem só vê não cria; quem não é membro recebe 404', async () => {
    await expect(createGoal('joao', { title: 'x', target: 1, agendaId: 'igreja' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(createGoal('intruso', { title: 'x', target: 1, agendaId: 'igreja' })).rejects.toMatchObject({ statusCode: 404 });
  });
  it('não aceita categoria (é pessoal) e quem participa cria e o log registra', async () => {
    await expect(createGoal('maria', { title: 'x', target: 1, agendaId: 'igreja', categoryId: 'c' })).rejects.toMatchObject({ statusCode: 400 });
    await createGoal('maria', { title: 'Oração', target: 3, agendaId: 'igreja' });
    expect(db.logs.map((l) => l.action)).toEqual(['meta.criada']);
  });
  it('"Ver" não conta; quem participa conta no contador ÚNICO, que fica na linha de quem criou a meta', async () => {
    await expect(updateGoalProgress('joao', 'meta', '2026-12-14', 2)).rejects.toMatchObject({ statusCode: 403 });
    await updateGoalProgress('maria', 'meta', '2026-12-14', 2);
    // o 2º valor interpolado do INSERT é o userId: o dono da meta, não quem clicou
    expect(db.sqls[0].slice(1)).toContain('ana');
    expect(db.sqls[0].slice(1)).not.toContain('maria');
    expect(db.logs.map((l) => l.action)).toEqual(['meta.contagem']);
  });
  it('quem participa não apaga meta de outra pessoa; o admin apaga', async () => {
    await expect(deleteGoal('maria', 'meta')).rejects.toMatchObject({ statusCode: 403 });
    await deleteGoal('ana', 'meta');
    expect(db.metas).toHaveLength(0);
  });
});
