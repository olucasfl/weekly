/**
 * Cartão de ocorrência (§6.6).
 *
 * Quatro estados: normal, feito (riscado), pulado (chip, sem risco) e importante.
 * Feito e pulado têm a **mesma** opacidade de propósito — o risco e o chip é que
 * carregam a diferença, porque opacidade sozinha não informa nada (§11.2).
 *
 * Usado na Semana e na Agenda. O que muda entre as duas é só o que vai no `meta`,
 * e a container query do CSS decide quanto cabe: o mesmo cartão aparece com 346px no
 * celular, 170px numa coluna do PC e 274px no painel de detalhe (§10.2).
 */
import { useState } from 'react';
import { Check, ChevronDown, Copy, Pencil, Trash2 } from 'lucide-react';
import { IconButton } from '../../components/ui';
import { formatTimeRange, formatDayMonth } from '../../lib/date';
import { tap } from '../../lib/motion';
import type { Occurrence } from '../../lib/types';

export type ItemCardProps = {
  item: Occurrence;
  onToggle: (done: boolean) => void;
  onToggleStep?: (stepId: string, done: boolean) => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  /** Na Agenda o dia não é óbvio pelo contexto, então ele entra no meta. */
  showDate?: boolean;
};

export function ItemCard({
  item, onToggle, onToggleStep, onEdit, onDuplicate, onDelete, showDate,
}: ItemCardProps) {
  const [open, setOpen] = useState(false);

  const color = item.category?.color;
  const steps = item.isMultiDay ? undefined : item.steps;
  const hasSteps = !!steps && steps.length > 0;
  const stepsDone = steps?.filter((s) => s.done).length ?? 0;

  const time = item.isMultiDay
    ? multiDayLabel(item)
    : formatTimeRange(item.startTime, item.endTime);

  return (
    <div className={`item${item.done ? ' is-done' : ''}`}>
      {color && <span className="item__bar" style={{ background: color }} aria-hidden />}

      <button
        type="button"
        className="item__check"
        aria-pressed={item.done}
        aria-label={item.done ? `Desmarcar ${item.title}` : `Marcar ${item.title} como feita`}
        onClick={() => { tap(); onToggle(!item.done); }}
      >
        <span className="item__box">
          {item.done && <Check size={15} strokeWidth={3} aria-hidden />}
        </span>
      </button>

      <div className="item__body">
        <div className="item__title">{item.title}</div>

        <div className="item__meta">
          {showDate && <span>{formatDayMonth(item.date)}</span>}
          {time && <span className="tnum">{time}</span>}
          {item.category && <span className="item__meta--full">{item.category.name}</span>}
          {item.type === 'SCHEDULED' && !item.isMultiDay && (
            <span className="item__meta--full">evento</span>
          )}
          {hasSteps && (
            <button
              type="button"
              className="item__steps-toggle"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {stepsDone}/{steps!.length} etapas
              <ChevronDown size={13} aria-hidden />
            </button>
          )}
        </div>

        {hasSteps && open && (
          <ul className="step-list">
            {steps!.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="step-check"
                  aria-pressed={s.done}
                  onClick={() => { tap(); onToggleStep?.(s.id, !s.done); }}
                >
                  <span className="step-check__box">
                    {s.done && <Check size={12} strokeWidth={3} aria-hidden />}
                  </span>
                  <span className={s.done ? 'step-check__text is-done' : 'step-check__text'}>
                    {s.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="item__actions">
        {onEdit && (
          <IconButton label={`Editar ${item.title}`} onClick={onEdit}>
            <Pencil size={17} />
          </IconButton>
        )}
        {onDuplicate && (
          <IconButton label={`Duplicar ${item.title}`} onClick={onDuplicate}>
            <Copy size={17} />
          </IconButton>
        )}
        {onDelete && (
          <IconButton label={`Apagar ${item.title}`} danger onClick={onDelete}>
            <Trash2 size={17} />
          </IconButton>
        )}
      </div>
    </div>
  );
}

/** `9/12 → 11/12 · começa` — o evento de vários dias diz em que ponto dele você está. */
function multiDayLabel(item: Occurrence): string {
  const span = item.endDate
    ? `${formatDayMonth(item.date)} → ${formatDayMonth(item.endDate)}`
    : formatDayMonth(item.date);
  const where = item.multiDayPos === 'start' ? 'começa'
    : item.multiDayPos === 'end' ? 'termina'
      : 'continua';
  return `${span} · ${where}`;
}
