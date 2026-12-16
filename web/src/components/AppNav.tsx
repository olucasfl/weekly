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
  { to: '/agenda',    Icon: ListTodo,     label: 'Rotinas' },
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

/*
 * O navegador sabe SOMAR uma animação ao estilo que já está no elemento?
 *
 * Faz toda a diferença aqui. Sem somar, a animação da pílula tem de levar
 * posições absolutas, medidas no instante do clique — e logo depois o rótulo
 * da aba abre, empurra as vizinhas e aquelas posições viram mentira. Medido:
 * a pílula ficava 47px fora do lugar por 150ms e só encaixava quando a
 * animação soltava.
 *
 * Somando, a animação carrega só o DESLOCAMENTO (de onde veio até aqui,
 * decaindo a zero) e a posição de base continua sendo atualizada pelo
 * `ResizeObserver` a cada quadro. O destino pode se mexer à vontade.
 *
 * Safari 16+ e Chrome têm. Quem não tiver cai no modo absoluto, que é o que
 * existia: o gesto fica menos preciso, nunca errado no fim.
 */
const SABE_SOMAR = typeof KeyframeEffect !== 'undefined'
  && 'composite' in KeyframeEffect.prototype;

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

      for (const velha of el.getAnimations()) velha.cancel();

      // Só o `transform`: a LARGURA é do `ResizeObserver`. Animá-la aqui
      // travava a pílula no tamanho da aba ainda fechada, e a largura certa
      // entrava de uma vez no último quadro — 27px de pulo no fim do gesto.
      const quadros = SABE_SOMAR
        ? [
            { transform: `translate(${(t.de.x - alvo.x).toFixed(1)}px, ${(t.de.y - alvo.y).toFixed(1)}px)` },
            { transform: 'translate(0px, 0px)' },
          ]
        : [
            { transform: `translate(${t.de.x}px, ${t.de.y}px)` },
            { transform: `translate(${alvo.x}px, ${alvo.y}px)` },
          ];

      const anim = el.animate(quadros, {
        duration: DUR_PILULA,
        easing: 'cubic-bezier(.22, 1, .36, 1)',
        ...(SABE_SOMAR ? { composite: 'add' as const } : null),
      });
      if (decorrido > 0) anim.currentTime = decorrido;

      /*
       * O RÓTULO DA ABA ABRE, pelo mesmo motivo e com o mesmo remédio.
       *
       * O CSS leva `.nav-tab__label` de `max-width: 0` ao teto quando a aba
       * fica ativa, mas a transição nunca rodava: a barra REMONTA, e o rótulo
       * nasce já aberto — não existe o estado fechado pintado antes para sair
       * dele. Medido: a palavra ia de 0 a 62px em um quadro.
       *
       * Aqui ela é animada à mão, adiantada para o mesmo ponto do trajeto da
       * pílula, para os dois andarem juntos. Abrir a largura mexe no layout da
       * barra — é o `ResizeObserver` que mantém a pílula colada à aba enquanto
       * isso acontece.
       */
      const rotulo = ativo?.querySelector<HTMLElement>('.nav-tab__label');
      if (!rotulo) return;

      /*
       * `scrollWidth`, não `getBoundingClientRect()`.
       *
       * A caixa do rótulo é o que a MINHA animação está encolhendo: medi-la no
       * meio do caminho devolve ~0, e a animação seguinte passa a ir de 0 a 0.
       * Deu para ver no teste — `max-width` parado em 0,25px e a palavra
       * aparecendo só quando a animação acabava. `scrollWidth` é a largura do
       * CONTEÚDO e ignora o `max-width`, então vale a qualquer momento.
       */
      const largura = rotulo.scrollWidth;
      if (largura === 0) return; // rótulo escondido (tela estreita, barra do PC)

      // Nada de empilhar: duas animações na mesma peça e a última, medida sobre
      // a primeira, vence com o valor errado.
      for (const velha of rotulo.getAnimations()) velha.cancel();

      const respiro = getComputedStyle(rotulo).marginLeft;
      const abrir = rotulo.animate(
        [
          { maxWidth: '0px', marginLeft: '0px', opacity: 0 },
          { maxWidth: `${largura}px`, marginLeft: respiro, opacity: 1 },
        ],
        { duration: DUR_PILULA, easing: 'cubic-bezier(.22, 1, .36, 1)' },
      );
      if (decorrido > 0) abrir.currentTime = decorrido;
    };

    medir(true);

    const aoRedimensionar = () => medir(false);
    window.addEventListener('resize', aoRedimensionar);

    /*
     * A aba ativa MUDA DE TAMANHO depois de virar ativa: o rótulo abre em
     * `max-width` ao longo de --dur-base, e com ele a aba alarga e as vizinhas
     * andam. Uma medição só, no instante do clique, daria uma pílula do tamanho
     * da aba FECHADA — curta e fora de lugar pelo resto da vida.
     *
     * O observador remede a cada quadro dessa abertura (`comGesto: false`: só
     * acompanha, não reanima). Também cobre de graça fonte que carrega tarde e
     * aparelho que vira de lado.
     */
    const observador = new ResizeObserver(() => medir(false));
    observador.observe(pai);
    for (const aba of pai.querySelectorAll('.nav-tab')) observador.observe(aba);

    return () => {
      window.removeEventListener('resize', aoRedimensionar);
      observador.disconnect();
    };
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
