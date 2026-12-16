/**
 * Itens dentro das agendas (Fase 2): quem marca, de quem é a marcação, apagar é soft
 * em agenda compartilhada, e só o admin restaura. Banco simulado em memória.
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Papel = 'VIEW' | 'PARTICIPATE' | 'EDIT_ALL' | 'ADMIN';
type T = { id: string; userId: string; title: string; inPersonal: boolean; archivedAt: Date | null; agendas: string[] };

const db = {
  membros: [] as { agendaId: string; userId: string; role: Papel }[],
  tarefas: [] as T[],
  completions: [] as Record<string, unknown>[],
  logs: [] as { agendaId: string; action: string; actorId: string }[],
  deletadas: [] as string[],
};

vi.mock('../../lib/prisma.js', () => {
  const visivel = (t: T, u: string) =>
    !t.archivedAt && ((t.userId === u && t.inPersonal) || t.agendas.some((a) => db.membros.some((m) => m.agendaId === a && m.userId === u)));
  return {
    prisma: {
      agendaMember: {
        findUnique: vi.fn(async ({ where }: { where: { agendaId_userId: { agendaId: string; userId: string } } }) =>
          db.membros.find((m) => m.agendaId === where.agendaId_userId.agendaId && m.userId === where.agendaId_userId.userId) ?? null),
      },
      user: { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ name: `nome-${where.id}`, email: 'x@y.z' })) },
      task: {
        findFirst: vi.fn(async ({ where }: { where: { id: string; OR?: { userId?: string }[]; agendas?: unknown } }) => {
          const t = db.tarefas.find((x) => x.id === where.id);
          if (!t) return null;
          // itemAccess usa `visibleTaskWhere` (OR[0].userId = quem olha); restoreItem usa `agendas.some`.
          if (where.OR) {
            const u = where.OR[0].userId!;
            if (!visivel(t, u)) return null;
            return {
              userId: t.userId, inPersonal: t.inPersonal, title: t.title,
              agendas: t.agendas.map((a) => ({
                agendaId: a,
                agenda: { members: db.membros.filter((m) => m.agendaId === a && m.userId === u).map((m) => ({ role: m.role })) },
              })),
            };
          }
          return t;
        }),
        findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => db.tarefas.find((x) => x.id === where.id)!),
        findUnique: vi.fn(async () => ({ categoryId: null })),
        create: vi.fn(async ({ data }: { data: { userId: string; title: string; inPersonal: boolean; agendas?: { create: { agendaId: string }[] } } }) => {
          const t: T = { id: `novo${db.tarefas.length}`, userId: data.userId, title: data.title, inPersonal: data.inPersonal, archivedAt: null, agendas: (data.agendas?.create ?? []).map((a) => a.agendaId) };
          db.tarefas.push(t);
          return t;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<T> }) => {
          const t = db.tarefas.find((x) => x.id === where.id)!;
          Object.assign(t, data);
          return t;
        }),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => { db.deletadas.push(where.id); }),
        findMany: vi.fn(async ({ where }: { where: { userId?: string; inPersonal?: boolean; id?: { in: string[] }; agendas?: { some: { agendaId: string } }; NOT: { agendas: { some: { agendaId: string } } } } }) =>
          db.tarefas.filter((t) => (where.userId === undefined || t.userId === where.userId)
            && (where.inPersonal === undefined || t.inPersonal === where.inPersonal)
            && (!where.agendas || t.agendas.includes(where.agendas.some.agendaId))
            && !t.agendas.includes(where.NOT.agendas.some.agendaId)
            && (!where.id || where.id.in.includes(t.id)))),
      },
      taskAgenda: {
        createMany: vi.fn(async ({ data }: { data: { taskId: string; agendaId: string }[] }) => {
          for (const d of data) db.tarefas.find((t) => t.id === d.taskId)!.agendas.push(d.agendaId);
        }),
        findMany: vi.fn(async ({ where }: { where: { taskId: string } }) => (db.tarefas.find((t) => t.id === where.taskId)?.agendas ?? []).map((agendaId) => ({ agendaId }))) },
      taskStep: { findMany: vi.fn(async () => []) },
      stepCompletion: { findMany: vi.fn(async () => []), updateMany: vi.fn() },
      category: { findFirst: vi.fn(async () => null) },
      goal: { findMany: vi.fn(async () => []) },
      completion: {
        findUnique: vi.fn(async () => null),
        upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => { db.completions.push(create); return create; }),
      },
      agendaLog: {
        create: vi.fn(async ({ data }: { data: { agendaId: string; action: string; actorId: string } }) => { db.logs.push(data); return data; }),
      },
      agenda: { findMany: vi.fn(async () => []), findUnique: vi.fn(async () => ({ name: 'Coral' })) },
    },
  };
});

const { createTask, deleteTask, restoreItem } = await import('../tasks/tasks.service.js');
const { trazerItens } = await import('./agendas.service.js');
const { markCompletion } = await import('../completions/completions.service.js');

const novo = { title: 'Culto', type: 'SCHEDULED', weekdays: [], date: '2026-12-20', startTime: '19:00', reminder: false, reminderMin: 0, active: true } as never;

beforeEach(() => {
  db.membros = [
    { agendaId: 'igreja', userId: 'ana', role: 'ADMIN' },
    { agendaId: 'igreja', userId: 'maria', role: 'PARTICIPATE' },
    { agendaId: 'igreja', userId: 'joao', role: 'VIEW' },
    { agendaId: 'igreja', userId: 'pedro', role: 'EDIT_ALL' },
  ];
  db.tarefas = [{ id: 'culto', userId: 'ana', title: 'Culto', inPersonal: true, archivedAt: null, agendas: ['igreja'] }];
  db.completions = [];
  db.logs = [];
  db.deletadas = [];
});

describe('criar item numa agenda', () => {
  it('quem só vê não cria (403) e nada é gravado', async () => {
    await expect(createTask('joao', { ...(novo as object), agendaIds: ['igreja'] } as never)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.tarefas).toHaveLength(1);
  });
  it('quem não é membro recebe 404 — a agenda nem "existe"', async () => {
    await expect(createTask('intruso', { ...(novo as object), agendaIds: ['igreja'] } as never)).rejects.toMatchObject({ statusCode: 404 });
    expect(db.tarefas).toHaveLength(1);
  });
  it('quem participa cria, o item entra na agenda e a Atividade registra', async () => {
    const t = await createTask('maria', { ...(novo as object), agendaIds: ['igreja'] } as never);
    expect(db.tarefas.find((x) => x.id === t.id)?.agendas).toEqual(['igreja']);
    expect(db.logs).toEqual([expect.objectContaining({ agendaId: 'igreja', action: 'item.criado', actorId: 'maria' })]);
  });
  it('sem Pessoal e sem agenda: 400', async () => {
    await expect(createTask('maria', { ...(novo as object), inPersonal: false, agendaIds: [] } as never)).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('marcar concluído', () => {
  it('"Ver" não marca (403)', async () => {
    await expect(markCompletion('joao', 'culto', '2026-12-20', true)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.completions).toEqual([]);
  });
  it('o estado fica na linha do CRIADOR e guarda quem concluiu', async () => {
    await markCompletion('maria', 'culto', '2026-12-20', true);
    expect(db.completions[0]).toMatchObject({ userId: 'ana', taskId: 'culto', done: true, doneById: 'maria' });
    expect(db.logs.map((l) => l.action)).toEqual(['marcacao.concluida']);
  });
  it('item que a pessoa não enxerga é 404', async () => {
    await expect(markCompletion('intruso', 'culto', '2026-12-20', true)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('apagar item de agenda compartilhada', () => {
  it('é soft: some para todos, não é delete, e o admin restaura', async () => {
    await deleteTask('pedro', 'culto', 'all');
    expect(db.deletadas).toEqual([]);
    expect(db.tarefas[0].archivedAt).toBeInstanceOf(Date);
    expect(db.logs.map((l) => l.action)).toEqual(['item.apagado']);

    await restoreItem('ana', 'igreja', 'culto');
    expect(db.tarefas[0].archivedAt).toBeNull();
    expect(db.logs.map((l) => l.action)).toEqual(['item.apagado', 'item.restaurado']);
  });
  it('quem participa não apaga o que outra pessoa criou (403)', async () => {
    await expect(deleteTask('maria', 'culto', 'all')).rejects.toMatchObject({ statusCode: 403 });
    expect(db.tarefas[0].archivedAt).toBeNull();
  });
  it('só o admin restaura: Editar tudo recebe 403', async () => {
    await deleteTask('pedro', 'culto', 'all');
    await expect(restoreItem('pedro', 'igreja', 'culto')).rejects.toMatchObject({ statusCode: 403 });
    expect(db.tarefas[0].archivedAt).not.toBeNull();
  });
  it('item só da Pessoal continua sendo apagado de verdade', async () => {
    db.tarefas.push({ id: 'diario', userId: 'ana', title: 'Diário', inPersonal: true, archivedAt: null, agendas: [] });
    await deleteTask('ana', 'diario', 'all');
    expect(db.deletadas).toEqual(['diario']);
  });
});

describe('trazer itens da Pessoal', () => {
  beforeEach(() => {
    db.tarefas.push(
      { id: 'dela1', userId: 'maria', title: 'Ensaio', inPersonal: true, archivedAt: null, agendas: [] },
      { id: 'dela2', userId: 'maria', title: 'Oração', inPersonal: true, archivedAt: null, agendas: ['igreja'] },
    );
  });
  it('quem só vê não traz (403); estranho recebe 404', async () => {
    await expect(trazerItens('joao', 'igreja', 'personal', null)).rejects.toMatchObject({ statusCode: 403 });
    await expect(trazerItens('intruso', 'igreja', 'personal', null)).rejects.toMatchObject({ statusCode: 404 });
  });
  it('"todos" traz só o que é dela e ainda não está na agenda — item continua único', async () => {
    const r = await trazerItens('maria', 'igreja', 'personal', null);
    expect(r).toEqual({ count: 1 });
    expect(db.tarefas.find((t) => t.id === 'dela1')!.agendas).toEqual(['igreja']);
    expect(db.tarefas.filter((t) => t.title === 'Ensaio')).toHaveLength(1);
    expect(db.logs.map((l) => l.action)).toEqual(['item.agendas']);
  });
  it('id de item alheio não entra (nem avisa que existe)', async () => {
    const r = await trazerItens('maria', 'igreja', 'personal', ['culto']);
    expect(r).toEqual({ count: 0 });
    expect(db.tarefas.find((t) => t.id === 'culto')!.agendas).toEqual(['igreja']);
  });
});

describe('trazer itens de outra agenda', () => {
  beforeEach(() => {
    db.membros.push(
      { agendaId: 'coral', userId: 'maria', role: 'PARTICIPATE' },
      { agendaId: 'coral', userId: 'pedro', role: 'EDIT_ALL' },
      { agendaId: 'coral', userId: 'joao', role: 'VIEW' },
    );
    db.tarefas.push(
      { id: 'c1', userId: 'maria', title: 'Ensaio', inPersonal: false, archivedAt: null, agendas: ['coral'] },
      { id: 'c2', userId: 'ana', title: 'Apresentação', inPersonal: false, archivedAt: null, agendas: ['coral'] },
    );
  });
  it('"Ver" na origem: 403; não-membro da origem: 404', async () => {
    await expect(trazerItens('joao', 'igreja', 'coral', null)).rejects.toMatchObject({ statusCode: 403 });
    await expect(trazerItens('ana', 'igreja', 'coral', null)).rejects.toMatchObject({ statusCode: 404 });
  });
  it('Participar leva só o que ela mesma criou', async () => {
    expect(await trazerItens('maria', 'igreja', 'coral', null)).toEqual({ count: 1 });
    expect(db.tarefas.find((t) => t.id === 'c1')!.agendas).toEqual(['coral', 'igreja']);
    expect(db.tarefas.find((t) => t.id === 'c2')!.agendas).toEqual(['coral']);
  });
  it('Editar tudo leva qualquer item da origem; log cita a origem', async () => {
    db.membros.find((m) => m.agendaId === 'igreja' && m.userId === 'pedro')!.role = 'EDIT_ALL';
    expect(await trazerItens('pedro', 'igreja', 'coral', ['c1', 'c2'])).toEqual({ count: 2 });
    expect(db.logs).toHaveLength(2);
  });
  it('origem igual ao destino: 400', async () => {
    await expect(trazerItens('maria', 'igreja', 'igreja', null)).rejects.toMatchObject({ statusCode: 400 });
  });
});
