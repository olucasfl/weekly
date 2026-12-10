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

/*
 * ONDE A PÍLULA ESTAVA, E O TRAJETO QUE ELA AINDA DEVE.
 *
 * A barra REMONTA a cada navegação — cada tela desenha a própria `AppNav`, e
 * entre uma e outra ainda passa pela `ScreenFallback`, que desenha mais uma.
 * São dois ou três elementos diferentes para um movimento só.
 *
 * A primeira versão guardava apenas a última caixa. O primeiro elemento a
 * montar consumia a animação e era descartado meio quadro depois; o que ficava
 * na tela já via `antes === alvo` e aparecia parado no destino. Medido: zero
 * animações 40ms após o toque, pílula já no lugar certo. Ou seja, funcionava e
 * não se via.
 *
 * Agora o trajeto é guardado com a HORA em que começou. Quem montar depois
 * recomeça a mesma animação e adianta para o ponto em que ela ia
 * (`currentTime`), em vez de voltar ao início ou desistir.
 */
const DUR_PILULA = 220;

const ultima: Record<string, { caixa: Caixa; path: string } | undefined> = {};
const trajeto: Record<string, { de: Caixa; em: number } | undefined> = {};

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

      // Rota nova abre um trajeto; remontagem na MESMA rota herda o que já havia.
      const anterior = ultima[slot];
      if (!anterior || anterior.path !== pathname) {
        trajeto[slot] = anterior ? { de: anterior.caixa, em: performance.now() } : undefined;
      }
      ultima[slot] = { caixa: alvo, path: pathname };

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

      const t = trajeto[slot];

      /*
       * Num trajeto, a pílula tem de JÁ ESTAR VISÍVEL quando sai.
       *
       * Ela remonta a cada navegação, então nasce em `opacity: 0` e o CSS a
       * esvai em 160ms — bem em cima dos 220ms da viagem. O resultado era uma
       * pílula pálida atravessando a barra: parecia que ela aparecia no lugar
       * novo, não que tinha ido até lá. Aqui o fundido é desligado por um
       * quadro, e o que se vê é o movimento.
       *
       * Sem trajeto (primeira pintura, virar o aparelho), o fundido fica: é
       * uma pílula surgindo do nada, e surgir seco é pior.
       */
      if (t) {
        el.style.transition = 'none';
        void el.offsetWidth;
        el.style.transition = '';
      }
      if (!comGesto || !t) return;
      if (t.de.x === alvo.x && t.de.w === alvo.w) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (typeof el.animate !== 'function') return;

      const decorrido = performance.now() - t.em;
      if (decorrido >= DUR_PILULA) return; // outro elemento já percorreu tudo

      const anim = el.animate(
        [
          { transform: `translate(${t.de.x}px, ${t.de.y}px)`, width: `${t.de.w}px` },
          { transform: `translate(${alvo.x}px, ${alvo.y}px)`, width: `${alvo.w}px` },
        ],
        { duration: DUR_PILULA, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
      if (decorrido > 0) anim.currentTime = decorrido;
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
