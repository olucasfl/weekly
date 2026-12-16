/**
 * "Trazer itens": escolhe a origem (Pessoal ou outra agenda sua) e os itens que entram também nesta agenda.
 * Continua sendo um item só — editar vale nos dois lugares.
 */
import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { Button, ListSkeleton } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useAgendas, useBringFromPersonal, useItemsFrom } from '../../lib/hooks';
import { formatDayMonth, todayISO } from '../../lib/date';

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function TrazerSheet({ agendaId, onClose }: { agendaId: string; onClose: () => void }) {
  const toast = useToast();
  const [de, setDe] = useState('personal');
  const { data: agendas = [] } = useAgendas();
  const { data = [], isLoading } = useItemsFrom(de);
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Origem: Pessoal + outras agendas em que dá para levar itens (quem só vê não leva).
  const origens = agendas.filter((a) => a.id !== agendaId && a.role !== 'VIEW');
  const nomeOrigem = de === 'personal' ? 'Pessoal' : (agendas.find((a) => a.id === de)?.name ?? 'outra agenda');
  const bring = useBringFromPersonal(agendaId, (m) => toast.error(m));

  // Só os que ainda não estão nesta agenda.
  const lista = useMemo(
    () => {
      const hoje = todayISO();
      // Evento que já passou não entra: não há o que trazer de algo que acabou.
      const passou = (i: (typeof data)[number]) => i.type === 'SCHEDULED' && !!i.date && (i.endDate ?? i.date) < hoje;
      return data.filter((i) => i.canEdit !== false && !passou(i) && !(i.agendas ?? []).some((a) => a.id === agendaId));
    },
    [data, agendaId],
  );
  const todos = lista.length > 0 && sel.size === lista.length;

  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  function trazer() {
    bring.mutate({ de, taskIds: [...sel] }, {
      onSuccess: (r) => { toast.show(r.count === 1 ? '1 item trazido.' : `${r.count} itens trazidos.`); onClose(); },
    });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Trazer itens"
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
        De qual agenda? O item continua sendo um só: aparece lá e aqui, e editar vale nos dois lugares.
      </p>
      <div className="agenda-tags" role="group" aria-label="Origem">
        <button type="button" className="chip chip--lg" aria-pressed={de === 'personal'} onClick={() => { setDe('personal'); setSel(new Set()); }}>Pessoal</button>
        {origens.map((a) => (
          <button key={a.id} type="button" className="chip chip--lg" aria-pressed={de === a.id} onClick={() => { setDe(a.id); setSel(new Set()); }}>
            {a.name}
          </button>
        ))}
      </div>

      {isLoading && <ListSkeleton rows={4} />}
      {!isLoading && lista.length === 0 && (
        <p className="meta dim">Nada para trazer de {nomeOrigem}: tudo já está nesta agenda, ou você não pode levar itens de lá.</p>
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
