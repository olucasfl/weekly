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
import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BarChart2, CalendarDays, ListTodo, Plus, Target, User } from 'lucide-react';
import { WeekRingLockup } from './WeekRing';

const TABS = [
  { to: '/',          Icon: CalendarDays, label: 'Semana' },
  { to: '/agenda',    Icon: ListTodo,     label: 'Agenda' },
  { to: '/metas',     Icon: Target,       label: 'Metas' },
  { to: '/progresso', Icon: BarChart2,    label: 'Progresso' },
  { to: '/perfil',    Icon: User,         label: 'Perfil' },
];

type Caixa = { x: number; y: number; w: number; h: number };

const ultima: Record<string, Caixa | undefined> = {};

function Indicador({ slot }: { slot: string }) {
  const { pathname } = useLocation();
  const pilula = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = pilula.current;
    const pai = el?.parentElement;
    if (!el || !pai) return;

    const medir = (comGesto: boolean) => {
      const ativo = pai.querySelector<HTMLElement>('.nav-tab.is-active');
      const p = pai.getBoundingClientRect();
      const a = ativo?.getBoundingClientRect();

      // Barra escondida pelo CSS (a do PC no celular, e vice-versa): medir aqui
      // guardaria zeros e jogaria a pílula da outra para o canto.
      if (!a || a.width === 0 || p.width === 0) { el.style.opacity = '0'; return; }

      const alvo: Caixa = { x: a.left - p.left, y: a.top - p.top, w: a.width, h: a.height };
      const antes = ultima[slot];
      ultima[slot] = alvo;

      /*
       * O LUGAR CERTO PRIMEIRO, o trajeto depois.
       *
       * A primeira versão fazia o contrário: punha a pílula na posição antiga e
       * agendava a nova para o quadro seguinte, contando com a transição do CSS
       * para desenhar o caminho. Entre uma aba e outra a árvore remonta (cada
       * tela desenha a própria AppNav, e ainda passa pelo fallback), e esse
       * segundo passo se perdia na remontagem: a pílula ficava UMA ABA ATRÁS,
       * indicando a tela de onde a pessoa tinha saído. Medido assim, nas cinco
       * abas.
       *
       * Agora o estado final é aplicado de imediato e o movimento é uma animação
       * à parte. Se ela não rodar — aba em segundo plano, navegador sem suporte,
       * movimento reduzido —, o pior caso é não ter o gesto, nunca apontar para
       * a aba errada.
       */
      el.style.width = `${alvo.w}px`;
      el.style.height = `${alvo.h}px`;
      el.style.transform = `translate(${alvo.x}px, ${alvo.y}px)`;
      el.style.opacity = '1';

      if (!comGesto || !antes) return;
      if (antes.x === alvo.x && antes.w === alvo.w) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (typeof el.animate !== 'function') return;

      el.animate(
        [
          { transform: `translate(${antes.x}px, ${antes.y}px)`, width: `${antes.w}px` },
          { transform: `translate(${alvo.x}px, ${alvo.y}px)`, width: `${alvo.w}px` },
        ],
        { duration: 220, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
    };

    medir(true);

    const aoRedimensionar = () => medir(false);
    window.addEventListener('resize', aoRedimensionar);
    return () => window.removeEventListener('resize', aoRedimensionar);
  }, [pathname, slot]);

  return <span className="nav-ind" ref={pilula} aria-hidden />;
}

function Tabs({ slot }: { slot: string }) {
  return (
    <>
      <Indicador slot={slot} />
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
            <Tabs slot="topo" />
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
        <Tabs slot="baixo" />
        {onCreate && (
          <button type="button" className="nav-create" onClick={onCreate} aria-label="Criar">
            <Plus size={23} strokeWidth={2.2} aria-hidden />
          </button>
        )}
      </nav>
    </>
  );
}
