import { describe, expect, it } from 'vitest';
import { copiasParaMembros, LEMBRETE_PADRAO_MIN } from './sharedPush.js';

const membro = (userId: string) => ({ userId, user: { id: userId, pushSubscriptions: [] } });
const tarefa = (membros: ReturnType<typeof membro>[][]) => ({
  id: 't', userId: 'ana', reminder: false, reminderMin: 5, important: true, countdownDays: 7,
  agendas: membros.map((m) => ({ agenda: { members: m } })),
});

describe('push de agenda compartilhada', () => {
  it('uma cópia por outro membro, nunca para o dono', () => {
    const c = copiasParaMembros(tarefa([[membro('ana'), membro('maria'), membro('joao')]]));
    expect(c.map((x) => x.userId)).toEqual(['maria', 'joao']);
  });
  it('quem está em duas agendas do item recebe uma vez só', () => {
    const c = copiasParaMembros(tarefa([[membro('maria')], [membro('maria'), membro('pedro')]]));
    expect(c.map((x) => x.userId)).toEqual(['maria', 'pedro']);
  });
  it('o lembrete é da pessoa: padrão fixo, e nada de contagem regressiva do criador', () => {
    const [c] = copiasParaMembros(tarefa([[membro('maria')]]));
    expect(c).toMatchObject({ reminder: true, reminderMin: LEMBRETE_PADRAO_MIN, important: false, countdownDays: null });
  });
  it('item sem agenda não gera cópia (quem desligou o aviso nem vem na consulta)', () => {
    expect(copiasParaMembros(tarefa([]))).toEqual([]);
  });
});
