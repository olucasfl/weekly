/**
 * Push de item de agenda compartilhada (Fase 4) — peça ADITIVA do job de notificações.
 *
 * O job agrupa as tarefas por dono e avisa o dono. Aqui, cada tarefa que está numa
 * agenda ganha uma **cópia para cada outro membro** que não desligou o aviso daquela
 * agenda (`AgendaMember.notify`), e o job as trata como tarefas dele.
 *
 * O lembrete é da PESSOA, não do item — os outros membros nem veem o do criador. Então a
 * cópia usa um padrão fixo (1 h antes) e nunca herda `important`/contagem regressiva.
 */
export const LEMBRETE_PADRAO_MIN = 60;

type MembroAvisavel = { userId: string; user: unknown };
type ComAgendas = {
  userId: string;
  agendas?: { agenda: { members: MembroAvisavel[] } }[];
};

/** As cópias do item para os membros (sem repetir pessoa, sem o dono). */
export function copiasParaMembros<T extends ComAgendas>(task: T): (T & { user: unknown })[] {
  const vistos = new Set<string>([task.userId]);
  const out: (T & { user: unknown })[] = [];
  for (const { agenda } of task.agendas ?? []) {
    for (const m of agenda.members) {
      if (vistos.has(m.userId)) continue;
      vistos.add(m.userId);
      out.push({
        ...task,
        userId: m.userId,
        user: m.user,
        reminder: true,
        reminderMin: LEMBRETE_PADRAO_MIN,
        important: false,
        countdownDays: null,
      });
    }
  }
  return out;
}
