/**
 * Pausar uma rotina, direto do cartão da Agenda.
 *
 * Dois estados, cada um com UMA ação principal, e o botão sempre diz o que vai
 * acontecer — é ele a confirmação, sem pergunta extra:
 *
 *  - rotina ativa   → atalhos (1 semana, 2 semanas, 1 mês) + data livre.
 *                     Botão: "Pausar até 20/12/2026".
 *  - rotina pausada → mostra até quando. Principal: "Retomar agora".
 *                     Secundário: "Mudar a data", que abre a escolha de data
 *                     com "Salvar nova data" (só liga se a data mudou).
 *
 * Nada é apagado: `pausedUntil` só esconde as ocorrências de hoje até a data. O
 * motor devolve a rotina sozinho no dia seguinte, e o histórico fica como está.
 */
import { useState } from 'react';
import { Sheet } from '../../components/Sheet';
import { Button, Chip, Field, Input } from '../../components/ui';
import { useSaveItem } from '../../lib/hooks';
import { addDaysISO, formatFull, todayISO } from '../../lib/date';
import type { Item } from '../../lib/types';

/** Pausada de verdade: a data ainda não passou. Depois dela a rotina já voltou. */
export function isPaused(item: Item, today = todayISO()): boolean {
  return !!item.pausedUntil && item.pausedUntil >= today;
}

const ATALHOS = [
  { dias: 7, nome: '1 semana' },
  { dias: 14, nome: '2 semanas' },
  { dias: 30, nome: '1 mês' },
];

export function PauseSheet({ item, onClose, onError, onDone }: {
  item: Item;
  onClose: () => void;
  onError: (m: string) => void;
  onDone: (m: string) => void;
}) {
  const hoje = todayISO();
  const pausada = isPaused(item, hoje);
  const atual = pausada ? item.pausedUntil! : null;

  // Pausada começa só mostrando; ativa já começa escolhendo a data.
  const [editando, setEditando] = useState(!pausada);
  const [ate, setAte] = useState(atual ?? addDaysISO(hoje, 7));
  const save = useSaveItem(onError);

  function gravar(pausedUntil: string | null, aviso: string) {
    save.mutate({ id: item.id, body: { pausedUntil } }, {
      onSuccess: () => { onDone(aviso); onClose(); },
    });
  }

  const dataValida = !!ate && ate >= hoje;

  /* ── rotina pausada, só mostrando ─────────────────────────────────────── */
  if (!editando) {
    return (
      <Sheet
        open
        onClose={onClose}
        title={item.title}
        footer={(
          <div className="stack" style={{ gap: 'var(--sp-3)' }}>
            <Button variant="primary" block loading={save.isPending}
                    onClick={() => gravar(null, `“${item.title}” voltou.`)}>
              Retomar agora
            </Button>
            <Button variant="ghost" block disabled={save.isPending}
                    onClick={() => setEditando(true)}>
              Mudar a data
            </Button>
          </div>
        )}
      >
        <div className="stack">
          <p>
            Pausada até <strong>{formatFull(atual!)}</strong>.
          </p>
          <p className="field-hint">
            Volta sozinha no dia seguinte. Retomar agora a traz de volta já.
          </p>
        </div>
      </Sheet>
    );
  }

  /* ── escolhendo a data (pausar, ou mudar a data de quem já está pausada) ─ */
  const mudou = ate !== atual;
  return (
    <Sheet
      open
      onClose={onClose}
      title={pausada ? 'Mudar a data' : `Pausar ${item.title}`}
      footer={(
        <div className="stack" style={{ gap: 'var(--sp-3)' }}>
          <Button variant="primary" block loading={save.isPending}
                  disabled={!dataValida || (pausada && !mudou)}
                  onClick={() => gravar(ate, pausada
                    ? `Volta depois de ${formatFull(ate)}.`
                    : `“${item.title}” pausada.`)}>
            {pausada ? 'Salvar nova data' : `Pausar até ${dataValida ? formatFull(ate) : '…'}`}
          </Button>
          {pausada && (
            <Button variant="ghost" block disabled={save.isPending}
                    onClick={() => { setAte(atual!); setEditando(false); }}>
              Voltar
            </Button>
          )}
        </div>
      )}
    >
      <div className="stack">
        <p className="field-hint">
          Some da Semana até a data e volta sozinha. Nada é apagado.
        </p>

        <div className="filter-row" role="group" aria-label="Atalhos de duração">
          {ATALHOS.map(({ dias, nome }) => {
            const alvo = addDaysISO(hoje, dias);
            return (
              <Chip key={dias} on={ate === alvo} onClick={() => setAte(alvo)}>
                {nome}
              </Chip>
            );
          })}
        </div>

        <Field label="Ou escolha o último dia da pausa">
          {({ id }) => (
            <Input id={id} type="date" value={ate} min={hoje}
                   onChange={(e) => setAte(e.target.value)} />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
