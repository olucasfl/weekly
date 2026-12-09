/**
 * A navegação (§6.14).
 *
 * Celular: barra flutuante de 62px, arredondada, acima da safe area — com o botão de
 * criar **dentro dela**, não como FAB solto que tapa o último item da lista. Só a aba
 * ativa mostra o rótulo; as outras ficam só no ícone, e abaixo de 380px nem a ativa
 * mostra, porque cinco abas e o botão não cabem.
 *
 * PC: header de 74px no topo. É o CSS que decide qual aparece, então nenhuma tela
 * precisa saber em qual está.
 *
 * As abas mudaram nesta rodada (N5 + N6): *Rotinas* e *Eventos* mostravam a mesma
 * tabela `Task` com um filtro diferente e viraram **Agenda**; *Metas* existia no menu
 * e caía numa tela que não existia.
 */
import { NavLink } from 'react-router-dom';
import { BarChart2, CalendarDays, ListTodo, Plus, Target, User } from 'lucide-react';
import { WeekRingLockup } from './WeekRing';

const TABS = [
  { to: '/',          Icon: CalendarDays, label: 'Semana' },
  { to: '/agenda',    Icon: ListTodo,     label: 'Agenda' },
  { to: '/metas',     Icon: Target,       label: 'Metas' },
  { to: '/progresso', Icon: BarChart2,    label: 'Progresso' },
  { to: '/perfil',    Icon: User,         label: 'Perfil' },
];

function Tabs() {
  return (
    <>
      {TABS.map(({ to, Icon, label }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) => `nav-tab${isActive ? ' is-active' : ''}`}
        >
          {({ isActive }) => (
            <>
              <Icon size={20} strokeWidth={isActive ? 2.1 : 1.7} aria-hidden />
              <span className="nav-tab__label">{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </>
  );
}

export function AppNav({ onCreate }: { onCreate?: () => void }) {
  return (
    <>
      {/* PC */}
      <header className="top-nav">
        <div className="top-nav__inner">
          <WeekRingLockup size={30} />
          <nav className="top-nav__links" aria-label="Seções">
            <Tabs />
          </nav>
          {onCreate && (
            <button type="button" className="btn btn--primary" style={{ marginLeft: 'auto' }}
                    onClick={onCreate}>
              <Plus size={18} aria-hidden />
              Novo
            </button>
          )}
        </div>
      </header>

      {/* celular */}
      <nav className="bottom-nav" aria-label="Seções">
        <Tabs />
        {onCreate && (
          <button type="button" className="nav-create" onClick={onCreate} aria-label="Criar">
            <Plus size={23} strokeWidth={2.2} aria-hidden />
          </button>
        )}
      </nav>
    </>
  );
}
