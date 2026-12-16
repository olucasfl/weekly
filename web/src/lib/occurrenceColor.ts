import type { Occurrence } from './types';

/**
 * A cor de uma ocorrência, num lugar só.
 *
 * Três telas desenhavam isto por conta própria e discordavam: o cartão do dia
 * só punha a barra colorida SE houvesse categoria, a grade de horários só
 * trocava a borda SE houvesse categoria, e o mês caía num cinza apagado. Um
 * evento sem categoria ficava, nas três, essencialmente invisível — branco
 * sobre branco.
 *
 * Com categoria, manda a categoria. Sem categoria e sendo EVENTO, vale o
 * vermelho: evento é data marcada, a coisa que não se repete e por isso não
 * pode passar batida. Rotina sem categoria segue neutra — ela volta amanhã.
 */
export function occurrenceColor(o: Pick<Occurrence, 'type' | 'category' | 'agendas'>): string | undefined {
  if (o.category?.color) return o.category.color;
  // Item de agenda compartilhada, sem categoria (categoria é de quem criou): vale a cor da agenda.
  if (o.agendas?.length) return o.agendas[0].color;
  return o.type === 'SCHEDULED' ? 'var(--event)' : undefined;
}
