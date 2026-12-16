/**
 * A regra mais importante do MCP aberto a todos: **cada token só alcança a conta
 * de quem o gerou.** Aqui o banco é simulado com duas contas, e cada serviço é
 * chamado pela conta A com ids que são da conta B. Nenhum pode ler, alterar,
 * ligar ou apagar o que é do outro.
 */
process.env.DATABASE_URL = 'postgresql://ninguem@localhost:1/vazio';
process.env.JWT_SECRET ??= 'teste';
process.env.JWT_REFRESH_SECRET ??= 'teste';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const A = 'user-a';
const B = 'user-b';

const donos: Record<string, Record<string, string>> = {
  task: { 'task-b': B, 'task-a': A },
  category: { 'cat-b': B, 'cat-a': A },
  goal: { 'goal-b': B, 'goal-a': A },
};
const escritas: string[] = [];

/** `findFirst({ where: { id, userId } })` só acha se o dono bate. */
function tabela(nome: keyof typeof donos) {
  return {
    findFirst: vi.fn(async ({ where }: { where: { id?: string; userId?: string; OR?: { userId?: string }[] } }) => {
      // `visibleTaskWhere` (itemAccess) manda o dono dentro de `OR`; as outras tabelas, em `userId`.
      // Metas: `goalFor` busca só por id e confere o dono depois — devolve com o dono real.
      const quem = where.userId ?? where.OR?.[0]?.userId ?? (nome === 'goal' && where.id ? donos[nome][where.id] : undefined);
      return where.id && donos[nome][where.id] === quem
        ? { id: where.id, userId: quem, inPersonal: true, title: 't', agendas: [], agendaId: null, target: 1 }
        : null;
    }),
    findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id, userId: donos[nome][where.id], inPersonal: true, title: 't' })),
    findUnique: vi.fn(async () => null),
    findMany: vi.fn(async () => []),
    create: vi.fn(async (a: unknown) => { escritas.push(`${nome}.create`); return a; }),
    update: vi.fn(async (a: unknown) => { escritas.push(`${nome}.update`); return a; }),
    delete: vi.fn(async (a: unknown) => { escritas.push(`${nome}.delete`); return a; }),
    count: vi.fn(async () => 0),
  };
}

vi.mock('./lib/prisma.js', () => ({
  prisma: {
    task: tabela('task'),
    category: tabela('category'),
    goal: tabela('goal'),
    completion: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async (a: unknown) => { escritas.push('completion.upsert'); return a; }),
    },
    taskStep: { findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []) },
    stepCompletion: { findMany: vi.fn(async () => []), updateMany: vi.fn(), upsert: vi.fn() },
    extraOccurrence: { upsert: vi.fn(async () => { escritas.push('extra.upsert'); }) },
    note: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async (a: { where: { userId_date: { userId: string } } }) => {
        escritas.push(`note.upsert:${a.where.userId_date.userId}`);
        return a;
      }),
    },
    $executeRaw: vi.fn(),
  },
}));

import { markCompletion, skipOccurrence, toggleStepCompletion } from './modules/completions/completions.service.js';
import { createTask, deleteTask, updateTask, addExtraOccurrence } from './modules/tasks/tasks.service.js';
import { assertOwnCategory, deleteCategory, updateCategory } from './modules/categories/categories.service.js';
import { createGoal, deleteGoal, updateGoal, updateGoalProgress } from './modules/goals/goals.service.js';
import { upsertNote } from './modules/notes/notes.service.js';

const task = { title: 't', type: 'RECURRING', weekdays: [1], startTime: '08:00', reminder: false, reminderMin: 0, active: true } as never;

beforeEach(() => { escritas.length = 0; });

describe('a conta A não alcança o que é da conta B', () => {
  it.each([
    ['marcar tarefa alheia', () => markCompletion(A, 'task-b', '2026-12-16', true)],
    ['pular tarefa alheia', () => skipOccurrence(A, 'task-b', '2026-12-16', true)],
    ['marcar etapa alheia', () => toggleStepCompletion(A, 'task-b', 's', '2026-12-16', true)],
    ['editar tarefa alheia', () => updateTask(A, 'task-b', { title: 'x' })],
    ['apagar tarefa alheia (só um dia)', () => deleteTask(A, 'task-b', 'one', '2026-12-16')],
    ['apagar tarefa alheia (daqui em diante)', () => deleteTask(A, 'task-b', 'forward')],
    ['dia extra em tarefa alheia', () => addExtraOccurrence(A, 'task-b', '2026-12-16')],
    ['criar item na categoria alheia', () => createTask(A, { ...(task as object), categoryId: 'cat-b' } as never)],
    ['mover item para a categoria alheia', () => updateTask(A, 'task-a', { categoryId: 'cat-b' })],
    ['editar categoria alheia', () => updateCategory(A, 'cat-b', { name: 'x' })],
    ['apagar categoria alheia', () => deleteCategory(A, 'cat-b')],
    ['ligar categoria alheia a uma categoria', () => assertOwnCategory(A, 'cat-b')],
    ['criar meta na categoria alheia', () => createGoal(A, { title: 'm', target: 1, categoryId: 'cat-b' })],
    ['editar meta alheia', () => updateGoal(A, 'goal-b', { title: 'x' })],
    ['mover meta para a categoria alheia', () => updateGoal(A, 'goal-a', { categoryId: 'cat-b' })],
    ['apagar meta alheia', () => deleteGoal(A, 'goal-b')],
    ['contar meta alheia', () => updateGoalProgress(A, 'goal-b', '2026-12-14', 1)],
  ])('%s é recusado e nada é gravado', async (_nome, fazer) => {
    await expect(fazer()).rejects.toMatchObject({ statusCode: 404 });
    expect(escritas).toEqual([]);
  });

  it('a anotação é sempre gravada na conta de quem chama', async () => {
    await upsertNote(A, '2026-12-16', 'oi');
    expect(escritas).toEqual([`note.upsert:${A}`]);
  });

  it('o que é da própria conta continua funcionando', async () => {
    await expect(assertOwnCategory(A, 'cat-a')).resolves.toBeUndefined();
    await expect(assertOwnCategory(A, null)).resolves.toBeUndefined();
    await expect(updateCategory(A, 'cat-a', { name: 'x' })).resolves.toBeTruthy();
    await expect(markCompletion(A, 'task-a', '2026-12-16', false)).resolves.toBeTruthy();
  });
});
