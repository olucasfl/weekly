/**
 * "Apagar só este dia" some da Semana; "pulei" continua aparecendo.
 *
 * São dois estados diferentes de propósito (ver CLAUDE.md §3): pular deixa o
 * cartão na tela com o chip, apagar o dia não deixa nada. Sem banco: só o que
 * `getWeekOccurrences` lê do Prisma é simulado.
 */
import { describe, expect, it, vi } from 'vitest';

const completions: { taskId: string; date: string; done: boolean; skipped: boolean; removed: boolean }[] = [];

vi.mock('../completions/completions.service.js', () => ({
  getCompletionsForTasks: async () => completions,
  getStepCompletionsForTasks: async () => [],
}));
vi.mock('../tasks/tasks.service.js', () => ({
  getExtraOccurrencesForTasks: async () => [],
  getStepsForTaskIds: async () => [],
  listTasks: async () => [],
}));

import { getWeekOccurrences } from './week.service.js';

// Rotina semanal de sábado (dia 6). Semana de 7 a 13/12/2026: sábado é 12/12.
const crisma = {
  id: 'crisma', title: 'Crisma', type: 'RECURRING' as const, weekdays: [6],
  startTime: '14:00', reminder: false, reminderMin: 0, active: true,
  recurrenceType: 'weekly', date: '2026-01-01',
};

async function semana() {
  return getWeekOccurrences('u', [crisma], '2026-12-07', '2026-12-12');
}

describe('dia apagado × dia pulado', () => {
  it('sem nada marcado, o sábado aparece', async () => {
    completions.length = 0;
    expect((await semana()).map((o) => o.date)).toEqual(['2026-12-12']);
  });

  it('pulado continua na tela, com skipped: true', async () => {
    completions.length = 0;
    completions.push({ taskId: 'crisma', date: '2026-12-12', done: false, skipped: true, removed: false });
    const res = await semana();
    expect(res).toHaveLength(1);
    expect(res[0].skipped).toBe(true);
  });

  it('apagado (removed) some da semana', async () => {
    completions.length = 0;
    completions.push({ taskId: 'crisma', date: '2026-12-12', done: false, skipped: true, removed: true });
    expect(await semana()).toHaveLength(0);
  });

  it('apagar um sábado não tira os outros', async () => {
    completions.length = 0;
    completions.push({ taskId: 'crisma', date: '2026-12-12', done: false, skipped: true, removed: true });
    const res = await getWeekOccurrences('u', [crisma], '2026-12-14', '2026-12-12');
    expect(res.map((o) => o.date)).toEqual(['2026-12-19']);
  });
});
