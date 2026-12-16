import { create } from 'zustand';

/**
 * O seletor do topo: `all` (padrão), `personal`, ou o id de uma agenda compartilhada.
 *
 * **Não é persistido de propósito:** o app sempre abre em "Todas". Quem ficou preso
 * numa agenda ontem e hoje não vê o resto do dia achando que sumiu coisa é o bug que
 * isto evita. A exceção é chegar por um convite — aí quem chama `set` é a tela do convite.
 */
export type AgendaFilter = 'all' | 'personal' | (string & {});

type Store = { agenda: AgendaFilter; set: (a: AgendaFilter) => void };

export const useAgendaFilter = create<Store>()((set) => ({
  agenda: 'all',
  set: (agenda) => set({ agenda }),
}));

/** Para as mutações otimistas, que precisam da chave da lista que a tela está mostrando. */
export const currentAgenda = (): AgendaFilter => useAgendaFilter.getState().agenda;

/** O pedaço de URL (`&agenda=…`) — vazio quando é "Todas". */
export const agendaParam = (a: AgendaFilter, first = false): string =>
  a === 'all' ? '' : `${first ? '?' : '&'}agenda=${encodeURIComponent(a)}`;
