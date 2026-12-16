/**
 * Agendas (spec: docs/agendas-compartilhadas.md §2.4).
 *
 * A Pessoal vem primeiro e é só informação: não se abre, não se apaga, não se convida
 * ninguém. As compartilhadas abrem a tela de gerenciar.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Lock, Plus, Users } from 'lucide-react';
import { AppNav } from '../../components/AppNav';
import { Badge, Button, Empty, ListSkeleton } from '../../components/ui';
import { useToast } from '../../components/Toast';
import { useAgendas, useCreateAgenda } from '../../lib/hooks';
import { AgendaFormSheet } from './AgendaFormSheet';
import { ROLE_LABEL } from './agendaMeta';

export function AgendasScreen() {
  const navigate = useNavigate();
  const toast = useToast();
  const { data: agendas = [], isLoading } = useAgendas();
  const [creating, setCreating] = useState(false);
  const create = useCreateAgenda((m) => toast.error(m));

  return (
    <>
      <AppNav />
      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">Perfil</div>
            <h1 className="screen-head__title">Agendas</h1>
          </div>
          <div className="screen-head__actions">
            <Button size="sm" variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
              Nova agenda
            </Button>
          </div>
        </header>

        <div className="agenda-list">
          <div className="agenda-card agenda-card--static">
            <span className="agenda-card__dot agenda-card__dot--personal" aria-hidden><Lock size={13} strokeWidth={2.4} /></span>
            <span className="agenda-card__main">
              <span className="agenda-card__name">Pessoal</span>
              <span className="agenda-card__meta">Só você vê. Sempre existe.</span>
            </span>
          </div>

          {isLoading && <ListSkeleton rows={2} />}

          {agendas.map((a) => (
            <button key={a.id} type="button" className="agenda-card" onClick={() => navigate(`/agendas/${a.id}`)}>
              <span className="agenda-card__dot" style={{ background: a.color }} aria-hidden />
              <span className="agenda-card__main">
                <span className="agenda-card__name">{a.name}</span>
                <span className="agenda-card__meta">
                  <Users size={13} aria-hidden /> {a.memberCount} {a.memberCount === 1 ? 'pessoa' : 'pessoas'}
                </span>
              </span>
              <Badge tone={a.role === 'ADMIN' ? 'info' : 'neutral'}>{ROLE_LABEL[a.role]}</Badge>
              <ChevronRight size={16} className="dim" aria-hidden />
            </button>
          ))}
        </div>

        {!isLoading && agendas.length === 0 && (
          <Empty
            ring={<Users size={44} strokeWidth={1.2} />}
            title="Nenhuma agenda compartilhada"
            text="Crie uma para dividir compromissos com a equipe, a família ou o casal, e convide por link."
            action={<Button variant="primary" icon={<Plus size={18} />} onClick={() => setCreating(true)}>Criar agenda</Button>}
          />
        )}
      </main>

      {creating && (
        <AgendaFormSheet
          title="Nova agenda"
          submitLabel="Criar"
          busy={create.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(d) => create.mutate(d, {
            onSuccess: (a) => {
              setCreating(false);
              toast.show('Agenda criada.');
              navigate(`/agendas/${(a as { id: string }).id}?aba=convite`);
            },
          })}
        />
      )}
    </>
  );
}
