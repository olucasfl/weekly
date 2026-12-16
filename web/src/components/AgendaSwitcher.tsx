/**
 * O seletor do topo: Todas · Pessoal · cada agenda compartilhada.
 *
 * Sem agenda compartilhada, mostra só o atalho "Agendas compartilhadas" (criar e convidar). Sempre abre em "Todas" (a escolha não é guardada; ver store/agendaFilter).
 */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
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

  // Ainda sem agenda compartilhada: só o atalho para criar a primeira (e convidar gente).
  if (agendas.length === 0) {
    return (
      <div className="agenda-switch" role="group" aria-label="Agendas">
        <Link to="/agendas" className="chip agenda-switch__manage agenda-switch__new">
          <Users size={14} aria-hidden /> Agendas compartilhadas
        </Link>
      </div>
    );
  }

  return (
    <div className="agenda-switch" role="group" aria-label="Agenda">
      <button type="button" className="chip" aria-pressed={agenda === 'all'} onClick={() => set('all')}>Todas</button>
      <button type="button" className="chip" aria-pressed={agenda === 'personal'} onClick={() => set('personal')}>Pessoal</button>
      {agendas.map((a) => (
        <button key={a.id} type="button" className="chip" aria-pressed={agenda === a.id} onClick={() => set(a.id)}>
          <span className="agenda-dot" style={{ background: a.color }} aria-hidden /> {a.name}
        </button>
      ))}
      <Link to="/agendas" className="chip agenda-switch__manage" aria-label="Criar e gerenciar agendas">
        <Users size={14} aria-hidden /> Agendas
      </Link>
    </div>
  );
}
