/**
 * Confirmação antes de apagar, na Agenda.
 *
 * Antes, a lixeira abria uma folha com UMA opção ("Apagar o evento", até para
 * rotina) e um toque nela apagava de vez — item, histórico e tudo. Era um toque
 * a mais do que nada, não uma confirmação: parecia só mais um menu.
 *
 * Aqui a pergunta é direta, o botão perigoso diz o que acontece, e o que sai
 * junto está escrito. Para rotina, lembra da pausa, que é o que quase sempre
 * se quer quando "apagar" é por um tempo.
 */
import { Sheet } from '../../components/Sheet';
import { Button } from '../../components/ui';
import type { Item } from '../../lib/types';

export function DeleteConfirm({ item, loading, onCancel, onConfirm }: {
  item: Item;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const rotina = item.type === 'RECURRING';
  return (
    <Sheet
      open
      onClose={onCancel}
      title={`Apagar “${item.title}”?`}
      footer={(
        <div className="stack" style={{ gap: 'var(--sp-3)' }}>
          <Button variant="danger" block loading={loading} loadingText="Apagando…"
                  onClick={onConfirm}>
            {rotina ? 'Apagar a rotina' : 'Apagar o evento'}
          </Button>
          <Button variant="ghost" block disabled={loading} onClick={onCancel}>
            Cancelar
          </Button>
        </div>
      )}
    >
      <div className="stack">
        <p>
          {rotina
            ? 'A rotina inteira some, com todo o histórico dela.'
            : 'O evento some de vez.'}
          {' '}Não dá para desfazer.
        </p>
        {rotina && (
          <p className="field-hint">
            Se é só por um tempo, cancele e use o botão de pausar.
          </p>
        )}
      </div>
    </Sheet>
  );
}
