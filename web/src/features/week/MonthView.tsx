/**
 * O mês (§6.9).
 *
 * B1: **um request só** para o mês inteiro (`/week?from=&to=`). Antes era um `/week`
 * por semana — cinco ou seis chamadas por mês navegado, cada uma com seu próprio
 * estado de carregamento, e o mês piscava inteiro até a última responder.
 *
 * Cada dia mostra até três pontos por categoria e um "+N" quando passa disso: a
 * contagem exata de um dia é coisa do dia, não da visão do mês.
 */
import { useMemo } from 'react';
import { occurrenceColor } from '../../lib/occurrenceColor';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton, Skeleton } from '../../components/ui';
import { useRange } from '../../lib/hooks';
import {
  addDaysISO, addMonths, formatMonthLong, monthEndISO, monthStartISO, orderedDayNames,
  weekStartOf,
} from '../../lib/date';

export function MonthView({ month, today, filterCat, onSelectDay, onChangeMonth }: {
  /** `YYYY-MM` */
  month: string;
  today: string;
  filterCat: string | null;
  onSelectDay: (iso: string) => void;
  onChangeMonth: (ym: string) => void;
}) {
  const first = monthStartISO(month);
  const last = monthEndISO(month);

  // A grade começa no primeiro dia da semana ANTES do dia 1 e termina no último dia
  // da semana que contém o fim do mês — é essa faixa que o request pede, não o mês
  // cru. `weekStartOf` já respeita a preferência de domingo ou segunda, então não há
  // dois caminhos para errar aqui.
  const gridFrom = weekStartOf(first);
  const gridTo = addDaysISO(weekStartOf(last), 6);

  const { data: occurrences = [], isLoading } = useRange(gridFrom, gridTo);

  const byDay = useMemo(() => {
    const map = new Map<string, { color: string; done: boolean }[]>();
    for (const o of occurrences) {
      if (filterCat && o.categoryId !== filterCat) continue;
      const list = map.get(o.date) ?? [];
      list.push({ color: occurrenceColor(o) ?? 'var(--text-faint)', done: o.done });
      map.set(o.date, list);
    }
    return map;
  }, [occurrences, filterCat]);

  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = gridFrom; d <= gridTo; d = addDaysISO(d, 1)) out.push(d);
    return out;
  }, [gridFrom, gridTo]);

  const dayNames = orderedDayNames();

  return (
    <section className="month">
      <div className="month__head">
        <IconButton label="Mês anterior" onClick={() => onChangeMonth(addMonths(month, -1))}>
          <ChevronLeft size={20} />
        </IconButton>
        <h2 className="month__title">{formatMonthLong(month)}</h2>
        <IconButton label="Próximo mês" onClick={() => onChangeMonth(addMonths(month, 1))}>
          <ChevronRight size={20} />
        </IconButton>
      </div>

      <div className="month__dows" aria-hidden>
        {dayNames.map((n) => <span key={n}>{n}</span>)}
      </div>

      {isLoading ? (
        <div className="month__grid">
          {Array.from({ length: days.length }, (_, i) => (
            <Skeleton key={i} h={62} r={10} />
          ))}
        </div>
      ) : (
        <div className="month__grid">
          {days.map((iso) => {
            const items = byDay.get(iso) ?? [];
            const outside = iso < first || iso > last;
            const allDone = items.length > 0 && items.every((i) => i.done);
            return (
              <button
                key={iso}
                type="button"
                className={[
                  'month__day',
                  outside ? 'is-outside' : '',
                  iso === today ? 'is-today' : '',
                  allDone ? 'is-complete' : '',
                ].filter(Boolean).join(' ')}
                aria-label={`${Number(iso.slice(8, 10))} — ${items.length} ${items.length === 1 ? 'item' : 'itens'}`}
                onClick={() => onSelectDay(iso)}
              >
                <span className="month__num tnum">{Number(iso.slice(8, 10))}</span>
                <span className="month__dots">
                  {items.slice(0, 3).map((i, k) => (
                    <span
                      key={k}
                      className="month__dot"
                      style={{ background: i.color, opacity: i.done ? 0.45 : 1 }}
                    />
                  ))}
                  {items.length > 3 && (
                    <span className="month__more tnum">+{items.length - 3}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
