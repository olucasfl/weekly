/**
 * Diálogo de escopo (F11 + §6.12).
 *
 * Sempre as três opções, sempre nessa ordem, **nunca um "Confirmar" genérico**:
 *
 *     Só a terça, 9 de dezembro        superfície neutra
 *     Deste dia em diante              superfície neutra
 *     Tudo, inclusive o histórico      --err-soft / --err-ink
 *
 * Para evento de data única só aparece a terceira linha, com o texto "Apagar o evento".
 *
 * Por que isto existe: hoje apagar é **sempre** "de hoje em diante"
 * (`tasks.service.ts`) e editar só oferece "só esse dia / rotina toda". Quem quer
 * apagar a academia de uma terça específica não tem como — ou perde o histórico, ou
 * perde a rotina daí para a frente.
 */
import { Sheet } from './Sheet';
import { formatDayLong } from '../lib/date';

/** O que a ação vai alcançar. */
export type Scope = 'one' | 'forward' | 'all';

export type ScopeDialogProps = {
  open: boolean;
  onClose: () => void;
  onPick: (scope: Scope) => void;
  /** `delete` pinta a terceira opção de vermelho; `edit` e `move` não. */
  action: 'delete' | 'edit' | 'move';
  /** Data da ocorrência em que a pessoa clicou. */
  date: string;
  /** Nome do item, para o diálogo dizer do que está falando. */
  title: string;
  /** Evento de data única: não há "esta e as próximas", só a coisa inteira. */
  single?: boolean;
};

const VERB: Record<ScopeDialogProps['action'], string> = {
  delete: 'Apagar',
  edit: 'Editar',
  move: 'Mover',
};

export function ScopeDialog({
  open, onClose, onPick, action, date, title, single,
}: ScopeDialogProps) {
  const verb = VERB[action];
  const dayLabel = formatDayLong(date);

  return (
    <Sheet open={open} onClose={onClose} title={`${verb} “${title}”`}>
      <div className="scope-list">
        {!single && (
          <>
            <button type="button" className="scope-option" onClick={() => onPick('one')}>
              <span className="scope-option__label">Só {lowerFirst(dayLabel)}</span>
              <span className="scope-option__hint">
                As outras ocorrências continuam como estão.
              </span>
            </button>

            <button type="button" className="scope-option" onClick={() => onPick('forward')}>
              <span className="scope-option__label">Deste dia em diante</span>
              <span className="scope-option__hint">
                O que já passou fica no histórico.
              </span>
            </button>
          </>
        )}

        <button
          type="button"
          className={`scope-option${action === 'delete' ? ' scope-option--danger' : ''}`}
          onClick={() => onPick('all')}
        >
          <span className="scope-option__label">
            {single
              ? `${verb} o evento`
              : action === 'delete'
                ? 'Tudo, inclusive o histórico'
                : 'Todas as ocorrências'}
          </span>
          <span className="scope-option__hint">
            {action === 'delete'
              ? 'Não dá para desfazer depois que o aviso sumir.'
              : 'Vale para as passadas e as futuras.'}
          </span>
        </button>
      </div>
    </Sheet>
  );
}

/** `Terça, 9 de dezembro` → `terça, 9 de dezembro`, para caber depois de "Só". */
function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
