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
import { useState, type CSSProperties } from 'react';
import { Check, ChevronDown, Copy, Pencil, SkipForward, Trash2, Undo2, X } from 'lucide-react';
import { IconButton } from '../../components/ui';
import { formatTimeRange, formatDayMonth } from '../../lib/date';
import { tap } from '../../lib/motion';
import { SWIPE_COMMIT, useSwipe } from '../../lib/swipe';
import { occurrenceColor } from '../../lib/occurrenceColor';
import type { Occurrence } from '../../lib/types';

export type ItemCardProps = {
  item: Occurrence;
  onToggle: (done: boolean) => void;
  onToggleStep?: (stepId: string, done: boolean) => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  /** F8: marcar/desmarcar "pulei". Sem isto, o botão não aparece. */
  onSkip?: (skipped: boolean) => void;
  /** M3: arrastar para a esquerda. Na Semana é "tirar deste dia". */
  onSwipeAway?: () => void;
  /** Na Agenda o dia não é óbvio pelo contexto, então ele entra no meta. */
  showDate?: boolean;
};

export function ItemCard({
  item, onToggle, onToggleStep, onEdit, onDuplicate, onDelete, onSkip, onSwipeAway, showDate,
}: ItemCardProps) {
  const [open, setOpen] = useState(false);

  /*
   * I6: item somente-leitura (feriado) não se edita, não se apaga, não se duplica e
   * não se marca como feito. Um feriado não é uma coisa que você faz — e as Tasks
   * dele são criadas pelo app, então deixar o lápis ali prometia uma edição que o
   * próximo sync desfazia.
   */
  const locked = item.readOnly === true;
  // Agenda compartilhada: quem só vê não marca; quem não pode editar não vê lápis nem lixeira.
  const noMark = item.canMark === false;
  const noEdit = item.canEdit === false;
  const sharedBy = item.createdBy && item.createdBy.isMe === false ? item.createdBy.name : null;

  /*
   * F8: pulado é um terceiro estado, não "meio feito".
   *
   * Antes a ocorrência pulada sumia da lista, e sumir é indistinguível de nunca
   * ter caído naquele dia. Agora ela fica, com chip e sem risco — o risco é de
   * feito. Mesma opacidade dos dois de propósito: opacidade sozinha não informa
   * nada para quem não enxerga bem a diferença (§6.6).
   */
  const skipped = item.skipped === true && !item.done;

  // M3: → marca feito, ← tira do dia. O gesto convive com os botões: quem usa mouse
  // nem sabe que ele existe, e quem usa o dedo não precisa acertar a caixa de 24px.
  const swipe = useSwipe({
    onRight: () => onToggle(!item.done),
    onLeft: onSwipeAway,
    disabled: item.isMultiDay || locked || noMark,
  });
  const committing = Math.abs(swipe.dx) > 120 * SWIPE_COMMIT;

  const color = occurrenceColor(item);
  const steps = item.isMultiDay ? undefined : item.steps;
  const hasSteps = !!steps && steps.length > 0;
  const stepsDone = steps?.filter((s) => s.done).length ?? 0;

  const time = item.isMultiDay
    ? multiDayLabel(item)
    : formatTimeRange(item.startTime, item.endTime);

  return (
    <div
      className={`item${item.done ? ' is-done' : ''}${skipped ? ' is-skipped' : ''}${swipe.swiping ? ' is-swiping' : ''}${locked ? ' is-locked' : ''}`}
      style={swipe.dx ? { transform: `translateX(${swipe.dx}px)` } : undefined}
      {...swipe.bind}
    >
      {/* o que aparece atrás do cartão enquanto ele desliza */}
      {swipe.swiping && (
        <span className={`item__swipe${swipe.dx > 0 ? ' is-right' : ' is-left'}`} aria-hidden>
          {swipe.dx > 0
            ? <Check size={20} strokeWidth={2.6} />
            : <X size={20} strokeWidth={2.6} />}
          {committing && <span className="item__swipe-label">{swipe.dx > 0 ? 'feito' : 'tirar'}</span>}
        </span>
      )}
      {color && <span className="item__bar" style={{ background: color }} aria-hidden />}

      {locked || noMark ? (
        // Um ponto no lugar da caixa: marca a coluna sem prometer um toque que não
        // faz nada. `aria-hidden` porque a informação já está no título do item.
        <span className="item__dot" aria-hidden />
      ) : (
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
      )}

      <div className="item__body">
        <div className="item__title">{item.title}</div>

        <div className="item__meta">
          {/* O chip vem primeiro: é o que explica por que o item está apagado. */}
          {skipped && <span className="chip chip--skip">pulei</span>}
          {showDate && <span>{formatDayMonth(item.date)}</span>}
          {time && <span className="tnum">{time}</span>}
          {(item.agendas ?? []).map((a) => (
            <span key={a.id} className="item__agenda">
              <span className="agenda-dot" style={{ background: a.color }} aria-hidden />{a.name}
            </span>
          ))}
          {sharedBy && (
            <span className="byline item__meta--full" style={{ '--ag': item.agendas?.[0]?.color } as CSSProperties} title={`Criado por ${sharedBy}`}>
              <span className="byline__avatar" aria-hidden>{sharedBy.trim().charAt(0).toUpperCase()}</span>
              <span className="byline__text"><span className="byline__label">criado por</span> <strong>{sharedBy.split(' ')[0]}</strong></span>
            </span>
          )}
          {item.done && item.doneBy?.name && item.doneBy.id !== item.createdBy?.id && (
            <span className="byline byline--done item__meta--full" title={`Concluído por ${item.doneBy.name}`}>
              <Check size={12} strokeWidth={3} aria-hidden />
              <span className="byline__text"><span className="byline__label">feito por</span> <strong>{item.doneBy.name.split(' ')[0]}</strong></span>
            </span>
          )}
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
        {/* F8: pular é o terceiro caminho, ao lado de feito e de não feito. Só
            aparece em item ainda não marcado, ou já pulado (para desfazer). */}
        {!locked && !noMark && onSkip && !item.done && (
          <IconButton
            label={skipped ? `Não pulei ${item.title}` : `Pulei ${item.title}`}
            onClick={() => { tap(); onSkip(!skipped); }}
          >
            {skipped ? <Undo2 size={17} /> : <SkipForward size={17} />}
          </IconButton>
        )}
        {!locked && !noEdit && onEdit && (
          <IconButton label={`Editar ${item.title}`} onClick={onEdit}>
            <Pencil size={17} />
          </IconButton>
        )}
        {!locked && !noEdit && onDuplicate && (
          <IconButton label={`Duplicar ${item.title}`} onClick={onDuplicate}>
            <Copy size={17} />
          </IconButton>
        )}
        {!locked && !noEdit && onDelete && (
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
