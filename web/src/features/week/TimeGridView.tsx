/**
 * A semana por horários.
 *
 * Sete colunas, uma por dia, com os itens em ordem de hora. Não é grade de horas com
 * linhas de 30 em 30 minutos: numa tela de celular isso dá 48 faixas vazias para cada
 * duas ocupadas. As horas aparecem **nos cartões**, não como régua.
 */
import { ItemSkeleton } from '../../components/ui';
import { formatTimeRange, orderedDayNames } from '../../lib/date';
import { tap } from '../../lib/motion';
import type { Occurrence } from '../../lib/types';

export function TimeGridView({
  occurrences, weekDays, today, selectedDate, isLoading, onSelectDay, onToggle,
}: {
  occurrences: Occurrence[];
  weekDays: string[];
  today: string;
  selectedDate: string;
  isLoading: boolean;
  onSelectDay: (iso: string) => void;
  onToggle: (taskId: string, date: string, done: boolean) => void;
}) {
  const dayNames = orderedDayNames();

  return (
    <div className="grid-week" role="list">
      {weekDays.map((iso, i) => {
        const items = occurrences
          .filter((o) => o.date === iso)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));

        return (
          <section
            key={iso}
            role="listitem"
            className={[
              'grid-col',
              iso === today ? 'is-today' : '',
              iso === selectedDate ? 'is-selected' : '',
            ].filter(Boolean).join(' ')}
          >
            <button type="button" className="grid-col__head" onClick={() => onSelectDay(iso)}>
              <span className="grid-col__abbr">{dayNames[i]}</span>
              <span className="grid-col__num tnum">{Number(iso.slice(8, 10))}</span>
            </button>

            <div className="grid-col__body">
              {isLoading && <ItemSkeleton />}
              {!isLoading && items.length === 0 && (
                <span className="grid-col__empty">livre</span>
              )}
              {items.map((o) => (
                <button
                  key={`${o.taskId}-${o.date}`}
                  type="button"
                  className={`grid-item${o.done ? ' is-done' : ''}`}
                  style={o.category ? { borderLeftColor: o.category.color } : undefined}
                  aria-pressed={o.done}
                  onClick={() => { tap(); onToggle(o.taskId, o.date, !o.done); }}
                >
                  <span className="grid-item__time tnum">
                    {formatTimeRange(o.startTime, o.endTime) || o.startTime}
                  </span>
                  <span className="grid-item__title">{o.title}</span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
