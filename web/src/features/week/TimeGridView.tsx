/**
 * A semana por horários.
 *
 * Sete colunas, uma por dia, com os itens em ordem de hora. Não é grade de horas com
 * linhas de 30 em 30 minutos: numa tela de celular isso dá 48 faixas vazias para cada
 * duas ocupadas. As horas aparecem **nos cartões**, não como régua.
 *
 * F9: o grid deixou de ser pôster. Dá para **arrastar um cartão para outro dia** e
 * para **tocar no vazio de uma coluna** e criar ali.
 *
 * Arrastar move **aquela ocorrência**, não a regra. É o que o gesto parece fazer:
 * você pegou um cartão e soltou noutro dia. Mudar a rotina inteira continua sendo
 * trabalho do formulário, onde dá para ver o que está mudando — um arrasto de meio
 * segundo não é lugar para redefinir "toda terça" sem querer.
 */
import { useRef, useState } from 'react';
import { occurrenceColor } from '../../lib/occurrenceColor';
import { Plus } from 'lucide-react';
import { ItemSkeleton } from '../../components/ui';
import { formatTimeRange, orderedDayNames } from '../../lib/date';
import { tap } from '../../lib/motion';
import type { Occurrence } from '../../lib/types';

/** Abaixo disto é toque, não arrasto: o dedo nunca fica parado de verdade. */
const DRAG_START = 10;

export function TimeGridView({
  occurrences, weekDays, today, selectedDate, isLoading, onSelectDay, onToggle,
  onMove, onCreate,
}: {
  occurrences: Occurrence[];
  weekDays: string[];
  today: string;
  selectedDate: string;
  isLoading: boolean;
  onSelectDay: (iso: string) => void;
  onToggle: (taskId: string, date: string, done: boolean) => void;
  /** F9: soltou o cartão noutro dia. Move só aquela ocorrência. */
  onMove?: (item: Occurrence, toDate: string) => void;
  /** F9: tocou no vazio de uma coluna. */
  onCreate?: (date: string) => void;
}) {
  const dayNames = orderedDayNames();
  const [dragging, setDragging] = useState<Occurrence | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  /** Que coluna está embaixo do ponteiro. `elementFromPoint` em vez de hit-test
      próprio: o navegador já sabe fazer isso, e acerta com scroll e zoom. */
  function dayUnder(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y);
    return el?.closest<HTMLElement>('[data-day]')?.dataset.day ?? null;
  }

  function onPointerDown(e: React.PointerEvent, item: Occurrence) {
    if (!onMove || item.readOnly) return;
    start.current = { x: e.clientX, y: e.clientY };
    moved.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent, item: Occurrence) {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    if (!moved.current && Math.hypot(dx, dy) < DRAG_START) return;

    if (!moved.current) { moved.current = true; setDragging(item); }
    setOverDay(dayUnder(e.clientX, e.clientY));
  }

  function onPointerUp(e: React.PointerEvent, item: Occurrence) {
    const wasDrag = moved.current;
    const target = wasDrag ? dayUnder(e.clientX, e.clientY) : null;

    start.current = null;
    moved.current = false;
    setDragging(null);
    setOverDay(null);

    if (!wasDrag) { tap(); onToggle(item.taskId, item.date, !item.done); return; }
    if (target && target !== item.date) { tap(); onMove?.(item, target); }
  }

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
            data-day={iso}
            className={[
              'grid-col',
              iso === today ? 'is-today' : '',
              iso === selectedDate ? 'is-selected' : '',
              dragging && overDay === iso && overDay !== dragging.date ? 'is-drop' : '',
            ].filter(Boolean).join(' ')}
          >
            <button type="button" className="grid-col__head" onClick={() => onSelectDay(iso)}>
              <span className="grid-col__abbr">{dayNames[i]}</span>
              <span className="grid-col__num tnum">{Number(iso.slice(8, 10))}</span>
            </button>

            <div className="grid-col__body">
              {isLoading && <ItemSkeleton />}

              {items.map((o) => (
                <button
                  key={`${o.taskId}-${o.date}`}
                  type="button"
                  className={[
                    'grid-item',
                    o.done ? 'is-done' : '',
                    o.skipped && !o.done ? 'is-skipped' : '',
                    o.readOnly ? 'is-locked' : '',
                    dragging?.taskId === o.taskId && dragging?.date === o.date ? 'is-dragging' : '',
                  ].filter(Boolean).join(' ')}
                  style={occurrenceColor(o) ? { borderLeftColor: occurrenceColor(o) } : undefined}
                  aria-pressed={o.done}
                  onPointerDown={(e) => onPointerDown(e, o)}
                  onPointerMove={(e) => onPointerMove(e, o)}
                  onPointerUp={(e) => onPointerUp(e, o)}
                  /* Sem `onMove` o arrasto nem começa, e aí o clique comum é quem
                     marca — teclado inclusive, que nunca passa pelo pointer. */
                  onClick={onMove ? undefined : () => { tap(); onToggle(o.taskId, o.date, !o.done); }}
                >
                  <span className="grid-item__time tnum">
                    {formatTimeRange(o.startTime, o.endTime) || o.startTime}
                  </span>
                  <span className="grid-item__title">{o.title}</span>
                </button>
              ))}

              {/* O vazio da coluna cria ali. Antes era texto morto dizendo "livre". */}
              {!isLoading && onCreate && (
                <button
                  type="button"
                  className="grid-col__add"
                  aria-label={`Criar em ${dayNames[i]}, dia ${Number(iso.slice(8, 10))}`}
                  onClick={() => { tap(); onCreate(iso); }}
                >
                  {items.length === 0
                    ? <span className="grid-col__empty">livre</span>
                    : <Plus size={15} aria-hidden />}
                </button>
              )}

              {!isLoading && !onCreate && items.length === 0 && (
                <span className="grid-col__empty">livre</span>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
