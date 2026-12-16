/**
 * O seletor de agenda do topo: UM botão grande que diz onde você está
 * ("Todas as agendas", "Pessoal" ou o nome da agenda) e abre a lista para trocar.
 *
 * O estado atual é o que mais importa, então o botão muda de cor e de ícone:
 *  - Todas      → roxo do app, ícone de camadas
 *  - Pessoal    → cinza escuro, cadeado ("só você vê")
 *  - uma agenda → a cor da agenda, com a bolinha dela
 * Ao lado, sempre, o botão "Agendas" (criar e gerenciar) — mesmo sem nenhuma criada.
 *
 * Nunca é persistido: o app sempre abre em "Todas" (ver store/agendaFilter).
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, Layers, Lock, Users } from 'lucide-react';
import { Sheet } from './Sheet';
import { useAgendas } from '../lib/hooks';
import { useAgendaFilter } from '../store/agendaFilter';

export function AgendaSwitcher() {
  const { data: agendas = [], isSuccess } = useAgendas();
  const agenda = useAgendaFilter((s) => s.agenda);
  const set = useAgendaFilter((s) => s.set);
  const [open, setOpen] = useState(false);

  // Saiu da agenda (ou ela foi apagada) enquanto estava filtrada: volta para Todas.
  useEffect(() => {
    if (isSuccess && agenda !== 'all' && agenda !== 'personal' && !agendas.some((a) => a.id === agenda)) set('all');
  }, [isSuccess, agenda, agendas, set]);

  const atual = agenda === 'all' || agenda === 'personal' ? null : agendas.find((a) => a.id === agenda) ?? null;
  const kind = agenda === 'all' ? 'all' : agenda === 'personal' ? 'personal' : 'agenda';
  const label = kind === 'all' ? 'Todas as agendas' : kind === 'personal' ? 'Pessoal' : atual?.name ?? '…';
  const hint = kind === 'all' ? 'Pessoal + compartilhadas' : kind === 'personal' ? 'Só você vê' : 'Agenda compartilhada';

  function escolher(a: string) {
    set(a);
    setOpen(false);
  }

  return (
    <>
      <div className="agenda-bar">
        <button
          type="button"
          className={`agenda-now agenda-now--${kind}`}
          style={atual ? ({ '--ag': atual.color } as CSSProperties) : undefined}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <span className="agenda-now__icon" aria-hidden>
            {kind === 'all' && <Layers size={18} />}
            {kind === 'personal' && <Lock size={17} />}
            {kind === 'agenda' && <span className="agenda-dot agenda-dot--lg" style={{ background: atual?.color }} />}
          </span>
          <span className="agenda-now__text">
            <span className="agenda-now__eyebrow">Vendo</span>
            <span className="agenda-now__label">{label}</span>
            <span className="agenda-now__hint">{hint}</span>
          </span>
          <ChevronDown size={18} aria-hidden />
        </button>

        <Link to="/agendas" className="agenda-manage" aria-label="Criar e gerenciar agendas">
          <Users size={18} aria-hidden />
          <span>Agendas</span>
        </Link>
      </div>

      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Qual agenda ver?">
          <div className="agenda-pick">
            <button type="button" className="agenda-pick__row" aria-pressed={agenda === 'all'} onClick={() => escolher('all')}>
              <span className="agenda-pick__icon"><Layers size={18} aria-hidden /></span>
              <span className="agenda-pick__text">
                <strong>Todas as agendas</strong>
                <span className="meta dim">Tudo junto: Pessoal e compartilhadas</span>
              </span>
              {agenda === 'all' && <Check size={20} aria-hidden />}
            </button>

            <button type="button" className="agenda-pick__row" aria-pressed={agenda === 'personal'} onClick={() => escolher('personal')}>
              <span className="agenda-pick__icon"><Lock size={17} aria-hidden /></span>
              <span className="agenda-pick__text">
                <strong>Pessoal</strong>
                <span className="meta dim">Só você vê</span>
              </span>
              {agenda === 'personal' && <Check size={20} aria-hidden />}
            </button>

            {agendas.map((a) => (
              <button key={a.id} type="button" className="agenda-pick__row" aria-pressed={agenda === a.id}
                      style={{ '--ag': a.color } as CSSProperties} onClick={() => escolher(a.id)}>
                <span className="agenda-pick__icon"><span className="agenda-dot agenda-dot--lg" style={{ background: a.color }} /></span>
                <span className="agenda-pick__text">
                  <strong>{a.name}</strong>
                  <span className="meta dim">{a.memberCount} {a.memberCount === 1 ? 'pessoa' : 'pessoas'}</span>
                </span>
                {agenda === a.id && <Check size={20} aria-hidden />}
              </button>
            ))}

            {agendas.length === 0 && (
              <p className="meta dim">Você ainda não tem agendas compartilhadas. Crie a primeira e convie alguém por link.</p>
            )}

            <Link to="/agendas" className="agenda-pick__manage" onClick={() => setOpen(false)}>
              <Users size={18} aria-hidden /> Criar e gerenciar agendas
            </Link>
          </div>
        </Sheet>
      )}
    </>
  );
}
