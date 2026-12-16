/**
 * O seletor do topo: Todas · Pessoal · cada agenda compartilhada.
 *
 * Só aparece para quem tem alguma agenda compartilhada — quem usa o app sozinho não vê
 * nada novo. Sempre abre em "Todas" (a escolha não é guardada; ver store/agendaFilter).
 */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import { useAgendas } from '../lib/hooks';
import { useAgendaFilter } from '../store/agendaFilter';

export function AgendaSwitcher() {
  const { data: agendas = [], isSuccess } = useAgendas();
  const agenda = useAgendaFilter((s) => s.agenda);
  const set = useAgendaFilter((s) => s.set);

  // Saiu da agenda (ou ela foi apagada) enquanto estava filtrada: volta para Todas.
  useEffect(() => {
    if (isSuccess && agenda !== 'all' && agenda !== 'personal' && !agendas.some((a) => a.id === agenda)) set('all');
  }, [isSuccess, agenda, agendas, set]);

  if (agendas.length === 0) return null;

  return (
    <div className="agenda-switch" role="group" aria-label="Agenda">
      <button type="button" className="chip" aria-pressed={agenda === 'all'} onClick={() => set('all')}>Todas</button>
      <button type="button" className="chip" aria-pressed={agenda === 'personal'} onClick={() => set('personal')}>Pessoal</button>
      {agendas.map((a) => (
        <button key={a.id} type="button" className="chip" aria-pressed={agenda === a.id} onClick={() => set(a.id)}>
          <span className="agenda-dot" style={{ background: a.color }} aria-hidden /> {a.name}
        </button>
      ))}
      <Link to="/agendas" className="chip agenda-switch__manage" aria-label="Gerenciar agendas">
        <Settings2 size={14} aria-hidden /> Gerenciar
      </Link>
    </div>
  );
}
