/**
 * Pausar uma rotina, direto do cartão da Agenda.
 *
 * Antes, pausar só existia dentro do formulário de edição, no meio de outros
 * vinte campos. Aqui é um gesto só: toca no ícone, escolhe até quando, pronto —
 * e, se já está pausada, a mesma folha mostra a data, deixa mudá-la e deixa
 * retomar agora.
 *
 * Nada é apagado: `pausedUntil` só esconde as ocorrências de hoje até a data. O
 * motor devolve a rotina sozinho no dia seguinte, e o histórico fica como está.
 */
import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Input } from '../../components/ui';
import { useSaveItem } from '../../lib/hooks';
import { addDaysISO, formatFull, todayISO } from '../../lib/date';
import type { Item } from '../../lib/types';

/** Pausada de verdade: a data ainda não passou. Depois dela a rotina já voltou. */
export function isPaused(item: Item, today = todayISO()): boolean {
  return !!item.pausedUntil && item.pausedUntil >= today;
}

export function PauseSheet({ item, onClose, onError, onDone }: {
  item: Item;
  onClose: () => void;
  onError: (m: string) => void;
  onDone: (m: string) => void;
}) {
  const hoje = todayISO();
  const pausada = isPaused(item, hoje);
  const [ate, setAte] = useState(pausada ? item.pausedUntil! : addDaysISO(hoje, 7));
  const save = useSaveItem(onError);

  function gravar(pausedUntil: string | null, aviso: string) {
    save.mutate({ id: item.id, body: { pausedUntil } }, {
      onSuccess: () => { onDone(aviso); onClose(); },
    });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={pausada ? 'Pausada' : 'Pausar'}
      footer={(
        <div className="row" style={{ gap: 'var(--sp-3)' }}>
          {pausada && (
            <Button variant="ghost" icon={<Play size={16} />} disabled={save.isPending}
                    onClick={() => gravar(null, `“${item.title}” voltou.`)}>
              Retomar agora
            </Button>
          )}
          <Button variant="primary" className="grow" icon={<Pause size={16} />}
                  loading={save.isPending} disabled={!ate || ate < hoje}
                  onClick={() => gravar(ate, pausada
                    ? 'Data atualizada.'
                    : `“${item.title}” pausada.`)}>
            {pausada ? 'Salvar data' : 'Pausar'}
          </Button>
        </div>
      )}
    >
      <div className="stack">
        <p className="field-hint">
          {pausada
            ? <>“{item.title}” está pausada até <strong>{formatFull(item.pausedUntil!)}</strong>. Volta sozinha no dia seguinte.</>
            : <>“{item.title}” some da Semana até a data que você escolher e volta sozinha. Nada é apagado.</>}
        </p>
        <Field label="Pausada até">
          {({ id }) => (
            <Input id={id} type="date" value={ate} min={hoje}
                   onChange={(e) => setAte(e.target.value)} />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
