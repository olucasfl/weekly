/**
 * O mês (§6.9).
 *
 * B1: **um request só** para o mês inteiro (`/week?from=&to=`). Antes era um
 * `/week` por semana — cinco ou seis chamadas por mês navegado, cada uma com seu
 * próprio estado de carregamento, e o mês piscava inteiro até a última responder.
 *
 * O QUE MUDOU EM DEZ/2026
 *
 * "Quero algo mais bonito e mais com cara de agenda mesmo, porque tá muito
 * simples." Era uma grade de bolinhas e metade da tela vazia embaixo. Duas
 * coisas estavam erradas, e nenhuma era decoração:
 *
 * 1. **Dois cabeçalhos de mês.** A tela já escreve "Dezembro / 2026" com setas,
 *    e esta view desenhava "Dezembro de 2026" com outro par de setas logo
 *    abaixo. O de dentro saiu; as setas de cima passaram a andar de mês.
 * 2. **Tocar num dia saía do mês.** Levava para a aba Dia, então a grade era um
 *    índice de saída, não uma agenda. Agora tocar SELECIONA, e o dia abre numa
 *    lista embaixo — que é justamente o espaço que estava sobrando. Para ir ao
 *    dia inteiro existe um botão que diz isso.
 *
 * As bolinhas continuam: numa coluna de 46px não cabe título, e inventar um
 * resumo de três letras seria pior do que a cor, que ao menos diz a categoria.
 * O nome agora aparece onde há espaço para ele — na lista de baixo.
 */
import { useEffect, useMemo, useState } from 'react';
import { occurrenceColor } from '../../lib/occurrenceColor';
import { CalendarDays, Plus } from 'lucide-react';
import { Button, Skeleton } from '../../components/ui';
import { useRange } from '../../lib/hooks';
import { tap } from '../../lib/motion';
import {
  addDaysISO, capitalizeFirst, formatDayLong, formatTimeRange, monthEndISO,
  monthStartISO, orderedDayNames, todayISO, weekStartOf,
} from '../../lib/date';
import type { Occurrence } from '../../lib/types';

export function MonthView({ month, today, filterCat, onOpenDay, onCreate }: {
  /** `YYYY-MM` */
  month: string;
  today: string;
  filterCat: string | null;
  /** Ir para a aba Dia naquele dia. É uma saída explícita, não o toque solto. */
  onOpenDay: (iso: string) => void;
  onCreate?: (iso: string) => void;
}) {
  const first = monthStartISO(month);
  const last = monthEndISO(month);

  // A grade começa no primeiro dia da semana ANTES do dia 1 e termina no último
  // dia da semana que contém o fim do mês — é essa faixa que o request pede, não
  // o mês cru. `weekStartOf` já respeita a preferência de domingo ou segunda.
  const gridFrom = weekStartOf(first);
  const gridTo = addDaysISO(weekStartOf(last), 6);

  const { data: occurrences = [], isLoading } = useRange(gridFrom, gridTo);

  /*
   * Qual dia a lista de baixo mostra. Começa em hoje quando hoje está no mês que
   * se está vendo, senão no dia 1 — abrir novembro e ver a lista de um dia de
   * dezembro seria responder a uma pergunta que ninguém fez.
   */
  const [picked, setPicked] = useState<string>(() =>
    today >= first && today <= last ? today : first);

  useEffect(() => {
    setPicked(todayISO() >= first && todayISO() <= last ? todayISO() : first);
  }, [first, last]);

  const porDia = useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    for (const o of occurrences) {
      if (filterCat && o.categoryId !== filterCat) continue;
      const list = map.get(o.date) ?? [];
      list.push(o);
      map.set(o.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [occurrences, filterCat]);

  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = gridFrom; d <= gridTo; d = addDaysISO(d, 1)) out.push(d);
    return out;
  }, [gridFrom, gridTo]);

  const dayNames = orderedDayNames();
  const doDia = porDia.get(picked) ?? [];

  /* Uma linha de resumo do mês. Não é enfeite: abrir o mês e não saber se ele
     está cheio ou vazio é o que fazia a tela parecer um calendário de parede. */
  const resumo = useMemo(() => {
    let total = 0;
    let feitos = 0;
    for (const [iso, list] of porDia) {
      if (iso < first || iso > last) continue;
      for (const o of list) { total++; if (o.done) feitos++; }
    }
    return { total, feitos };
  }, [porDia, first, last]);

  return (
    <section className="month">
      <div className="month__dows" aria-hidden>
        {dayNames.map((n) => <span key={n}>{n}</span>)}
      </div>

      {isLoading ? (
        <div className="month__grid">
          {Array.from({ length: days.length }, (_, i) => (
            <Skeleton key={i} h={58} r={10} />
          ))}
        </div>
      ) : (
        <div className="month__grid">
          {days.map((iso) => {
            const items = porDia.get(iso) ?? [];
            const outside = iso < first || iso > last;
            const allDone = items.length > 0 && items.every((i) => i.done);
            const dow = new Date(`${iso}T00:00:00`).getDay();
            return (
              <button
                key={iso}
                type="button"
                className={[
                  'month__day',
                  outside ? 'is-outside' : '',
                  iso === today ? 'is-today' : '',
                  iso === picked ? 'is-picked' : '',
                  allDone ? 'is-complete' : '',
                  dow === 0 || dow === 6 ? 'is-weekend' : '',
                ].filter(Boolean).join(' ')}
                aria-pressed={iso === picked}
                aria-label={`${Number(iso.slice(8, 10))} — ${items.length} ${items.length === 1 ? 'item' : 'itens'}`}
                onClick={() => { tap(); setPicked(iso); }}
              >
                <span className="month__num tnum">{Number(iso.slice(8, 10))}</span>
                <span className="month__dots">
                  {items.slice(0, 3).map((o, k) => (
                    <span
                      key={k}
                      className="month__dot"
                      style={{
                        background: occurrenceColor(o) ?? 'var(--text-faint)',
                        opacity: o.done ? 0.45 : 1,
                      }}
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

      {/* ── O dia escolhido, embaixo. Era espaço morto. ── */}
      <div className="month-day">
        <div className="month-day__head">
          <div className="month-day__when">
            <h3 className="month-day__title">
              {capitalizeFirst(formatDayLong(picked))}
            </h3>
            <span className="month-day__count">
              {doDia.length === 0 ? 'nada marcado'
                : `${doDia.length} ${doDia.length === 1 ? 'item' : 'itens'}`}
            </span>
          </div>
          <Button size="sm" variant="ghost" onClick={() => { tap(); onOpenDay(picked); }}>
            <CalendarDays size={16} aria-hidden />
            Abrir
          </Button>
        </div>

        {doDia.length > 0 ? (
          <ul className="month-day__list">
            {doDia.map((o) => (
              <li
                key={`${o.taskId}-${o.date}`}
                className={`month-day__row${o.done ? ' is-done' : ''}${o.skipped && !o.done ? ' is-skipped' : ''}`}
                style={occurrenceColor(o) ? { borderLeftColor: occurrenceColor(o)! } : undefined}
              >
                <span className="month-day__time tnum">
                  {formatTimeRange(o.startTime, o.endTime) || '—'}
                </span>
                <span className="month-day__name">{o.title}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="month-day__empty">
            <p className="muted">Nenhum item neste dia.</p>
            {onCreate && (
              <Button size="sm" variant="secondary" onClick={() => { tap(); onCreate(picked); }}>
                <Plus size={16} aria-hidden />
                Criar aqui
              </Button>
            )}
          </div>
        )}

        {resumo.total > 0 && (
          <p className="month-day__sum">
            No mês: <strong className="tnum">{resumo.total}</strong>
            {' '}{resumo.total === 1 ? 'item' : 'itens'},
            {' '}<strong className="tnum">{resumo.feitos}</strong> {resumo.feitos === 1 ? 'feito' : 'feitos'}.
          </p>
        )}
      </div>
    </section>
  );
}
