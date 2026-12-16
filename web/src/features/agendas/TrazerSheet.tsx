/**
 * "Trazer da Pessoal": escolhe itens que já são seus e põe também nesta agenda.
 * Continua sendo um item só — editar vale nos dois lugares.
 */
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { Button, ListSkeleton } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useBringFromPersonal, usePersonalItems } from '../../lib/hooks';
import { formatDayMonth } from '../../lib/date';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function TrazerSheet({ agendaId, onClose }: { agendaId: string; onClose: () => void }) {
  const toast = useToast();
  const { data = [], isLoading } = usePersonalItems();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const bring = useBringFromPersonal(agendaId, (m) => toast.error(m));

  // Só os que ainda não estão nesta agenda.
  const lista = useMemo(() => data.filter((i) => !(i.agendas ?? []).some((a) => a.id === agendaId)), [data, agendaId]);
  const todos = lista.length > 0 && sel.size === lista.length;

  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  function trazer() {
    bring.mutate({ taskIds: [...sel] }, {
      onSuccess: (r) => { toast.show(r.count === 1 ? '1 item trazido.' : `${r.count} itens trazidos.`); onClose(); },
    });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Trazer da Pessoal"
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" className="grow" disabled={sel.size === 0} loading={bring.isPending} onClick={trazer}>
            {sel.size === 0 ? 'Trazer' : `Trazer ${sel.size}`}
          </Button>
        </>
      )}
    >
      <p className="field-hint">
        O item continua sendo um só: aparece na sua Pessoal e aqui, e editar vale nos dois lugares.
      </p>

      {isLoading && <ListSkeleton rows={4} />}
      {!isLoading && lista.length === 0 && (
        <p className="meta dim">Tudo da sua Pessoal já está nesta agenda (ou você ainda não criou nada).</p>
      )}

      {lista.length > 0 && (
        <>
          <Button size="sm" variant="ghost" onClick={() => setSel(todos ? new Set() : new Set(lista.map((i) => i.id)))}>
            {todos ? 'Desmarcar todos' : `Selecionar todos (${lista.length})`}
          </Button>
          <ul className="trazer-list">
            {lista.map((i) => {
              const on = sel.has(i.id);
              return (
                <li key={i.id}>
                  <button type="button" className="trazer-row" aria-pressed={on} onClick={() => toggle(i.id)}>
                    <span className="item__box">{on && <Check size={15} strokeWidth={3} aria-hidden />}</span>
                    <span className="trazer-row__text">
                      <span className="trazer-row__title">{i.title}</span>
                      <span className="meta dim">
                        {i.type === 'SCHEDULED'
                          ? (i.date ? formatDayMonth(i.date) : 'evento')
                          : `rotina · ${i.weekdays.length ? i.weekdays.map((d) => DIAS[d]).join(', ') : i.recurrenceType}`}
                        {' · '}{i.startTime}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Sheet>
  );
}
