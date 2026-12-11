/**
 * A SPLASH DO APP — e ela é a MESMA que o iOS já desenhou.
 *
 * O histórico desta tela é um histórico de erro meu, e vale escrever para não se
 * repetir. Antes havia duas aberturas: a `apple-touch-startup-image`, que o
 * sistema mostra ao tocar no atalho, e uma splash animada em React logo depois.
 * Por mais que eu igualasse gradiente, ícone e medidas, a emenda aparecia — "abre
 * um, fecha e abre outro". Então apaguei a animada. Ficou uma só, correta, e
 * PARADA: "ta sem animacao nenhuma". Também verdade.
 *
 * A saída não é escolher entre as duas. É que a imagem do sistema seja o
 * PRIMEIRO QUADRO desta — e aqui isso é afirmação verificável, não figura de
 * retórica:
 *
 *   - o fundo é o mesmo gradiente de três paradas, no mesmo ângulo (§ app.css);
 *   - a aura é o mesmo `radial-gradient`, no mesmo raio (204,6px);
 *   - o anel são os MESMOS sete arcos, com raio 66, traço 21,35 e as mesmas
 *     sete rotações — as constantes abaixo repetem a fórmula de
 *     `scripts/gen-assets.mjs`, que é quem gera o PNG;
 *   - o centro fica em 50% × 46vh, como o `cy = h * 0.46` do PNG. Em standalone
 *     o iOS entrega a tela inteira à webview, então `100vh` é a altura do
 *     aparelho: o mesmo 46%.
 *
 * Com o quadro 0 igual, a troca de tela do sistema é invisível, e a animação
 * **só pode andar para frente**: nada aparece do nada e nada desaparece. Essa é
 * a regra desta tela. Um arco não pode "entrar", porque no PNG ele já está lá —
 * se entrasse, voltaríamos ao defeito de duas aberturas diferentes.
 *
 * O QUE ANDA PARA FRENTE
 *
 *   rastro    um arco claro dá UMA volta no anel e se apaga. Não é spinner:
 *             spinner é laço infinito em velocidade constante; este tem uma
 *             volta, desacelera e sai. É o gesto de "ler a semana".
 *   brilho    um halo mais apertado nasce em zero atrás da marca. Aparecer é
 *             somar, então é permitido; a aura do PNG não pode CLAREAR (já está
 *             em opacidade 1 no quadro 0), só crescer — e cresce.
 *   nome      "Weekly" e a linha de baixo sobem e aparecem. Nunca estiveram no
 *             PNG, e nem podiam: o `sharp` rasteriza com as fontes do sistema e
 *             Space Grotesk não existe na máquina de build. Na webview existe.
 *   saída     o conjunto cresce 4% e o fundo se apaga, abrindo para o app, que
 *             já está montado e carregado por baixo.
 *
 * O NOME ESPERA A FONTE. `@fontsource` serve com `font-display: swap`: se a
 * Space Grotesk chegar depois do nome aparecer, o glifo troca na cara da pessoa.
 * Então o nome só abre quando a fonte está pronta — com teto, porque esperar
 * fonte para sempre é pior do que uma sem-serifa qualquer por meio segundo.
 *
 * TEMA: ESTA TELA SEGUE `prefers-color-scheme`, NÃO `data-theme`. Parece errado
 * e é o único jeito certo. Quem escolhe a imagem do sistema é a media query do
 * `<link>`, que só conhece a preferência do APARELHO. Se a pessoa forçou tema
 * claro num iPhone no escuro, o iOS mostra a splash escura — e esta tem de
 * continuar escura, senão a emenda volta. Quem conserta a diferença é o fundido
 * de saída, que é o que o próprio iOS faria.
 */
import { useEffect, useRef, useState } from 'react';

/* ─── a geometria do PNG, pela mesma fórmula ──────────────────────────────────
   Qualquer mudança aqui tem de acontecer em `scripts/gen-assets.mjs` também, e
   vice-versa: são os dois lados de uma emenda que ninguém pode ver. */

const RAIO = 66;                                 // px de CSS
const TRACO = RAIO * (5.5 / 17);                 // a proporção do ícone
const CAIXA = (RAIO + TRACO) * 2;
const CENTRO = CAIXA / 2;
const CIRCUNF = 2 * Math.PI * RAIO;

/** Mesmo `arcDash` do gerador: com `linecap: round` o arco mede `dash + traço`. */
const DASH = CIRCUNF / 7 - TRACO * 1.62;

/** O rastro: ~1,2 arco de comprimento. Mais curto vira risco, mais longo vira anel. */
const RASTRO = 40;

const ARCOS = Array.from({ length: 7 }, (_, i) => ({
  // `full: 4, coralAt: 4` do gerador: 0–3 cheios, 4 coral (hoje), 5–6 vazios
  tipo: i === 4 ? 'coral' : i < 4 ? 'cheio' : 'vazio',
  giro: -90 + i * (360 / 7),
}));

/* ─── a coreografia, em ms ────────────────────────────────────────────────────

   `nomeMin`/`nomeTeto` cercam a espera pela fonte; `espera` e `fundido` contam
   A PARTIR DO NOME TER ABERTO, não do começo. Essa é a diferença entre uma
   splash de relógio e uma que sai quando está pronta: numa rede ruim a fonte
   atrasa, e com tempo fixo a saída começaria antes do nome terminar de entrar.

   Os números conversam com os `animation-delay` de app.css. */

const PLENO = { nomeMin: 240, nomeTeto: 700, espera: 580, fundido: 400 };

/** Movimento reduzido não é "nada acontece": é o mesmo sem deslocamento, e curto. */
const CURTO = { nomeMin: 120, nomeTeto: 400, espera: 320, fundido: 300 };

/** O que o nome precisa para não trocar de glifo no meio da entrada. */
const FONTE = '600 1.75rem "Space Grotesk"';

function movimentoReduzido() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function Splash({ aoSair }: { aoSair: () => void }) {
  const [nome, setNome] = useState(false);
  const [semFonte, setSemFonte] = useState(false);
  const [saindo, setSaindo] = useState(false);

  // Pelo ref, e não pelas dependências: o App re-renderiza enquanto a splash
  // está no ar (a sessão, as queries), e uma função nova a cada render
  // reiniciaria os cronômetros — a splash nunca sairia.
  const sair = useRef(aoSair);
  sair.current = aoSair;

  const reduzido = useRef(false);
  if (typeof window !== 'undefined') reduzido.current = movimentoReduzido();

  useEffect(() => {
    const t = reduzido.current ? CURTO : PLENO;
    let aberto = false;
    let vivo = true;   // a fonte pode chegar depois da splash sair
    let inicioDaSaida = 0;
    let fim = 0;

    const abrirNome = () => {
      if (aberto || !vivo) return;
      aberto = true;
      // Estourou o teto sem a fonte? Então o nome FICA na fonte de sistema. Ver
      // `.splash--sem-fonte`: glifo trocando no meio da entrada é pior que fonte
      // errada por um segundo, e foi o que apareceu no primeiro teste.
      if (!document.fonts.check(FONTE)) setSemFonte(true);
      setNome(true);
      inicioDaSaida = window.setTimeout(() => setSaindo(true), t.espera);
      fim = window.setTimeout(() => sair.current(), t.espera + t.fundido);
    };

    // A BUSCA DA FONTE COMEÇA AGORA, não em `nomeMin`. São 240ms de vantagem de
    // graça, e numa rede ruim é o que decide se o nome sai na fonte certa.
    // `nomeMin` deixa de ser quando se pede a fonte e passa a ser só o piso:
    // mesmo com ela em cache, o nome não entra antes disso — abrir junto com a
    // marca empilharia dois movimentos no mesmo instante.
    let chao = 0;
    const piso = new Promise<void>((ok) => { chao = window.setTimeout(ok, t.nomeMin); });
    void Promise.all([document.fonts.load(FONTE).catch(() => {}), piso]).then(abrirNome);
    const teto = window.setTimeout(abrirNome, t.nomeTeto);

    return () => {
      vivo = false;
      clearTimeout(chao);
      clearTimeout(teto);
      clearTimeout(inicioDaSaida);
      clearTimeout(fim);
      // O fundo de emergência que o index.html pinta antes do React montar
      // (para não haver um lampejo de cor chapada entre a imagem do sistema e
      // esta tela) sai junto com a splash — daí em diante o fundo é o do tema.
      document.documentElement.style.background = '';
    };
  }, []);

  return (
    <div
      className={['splash', saindo && 'is-out', semFonte && 'splash--sem-fonte']
        .filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      <div className="splash__lockup">
        <div className="splash__aura" />
        <div className="splash__brilho" />

        <div className="splash__anel">
          <svg width={CAIXA.toFixed(4)} height={CAIXA.toFixed(4)}
               viewBox={`0 0 ${CAIXA.toFixed(4)} ${CAIXA.toFixed(4)}`}>
            {ARCOS.map((arco) => (
              <circle
                key={arco.giro}
                className={arco.tipo}
                cx={CENTRO.toFixed(4)} cy={CENTRO.toFixed(4)} r={RAIO.toFixed(2)}
                fill="none"
                strokeWidth={TRACO.toFixed(2)}
                strokeLinecap="round"
                strokeDasharray={`${DASH.toFixed(2)} ${CIRCUNF.toFixed(2)}`}
                transform={`rotate(${arco.giro.toFixed(4)} ${CENTRO.toFixed(4)} ${CENTRO.toFixed(4)})`}
              />
            ))}
          </svg>
        </div>

        {/* O giro vai numa DIV, não no `<g>`: em HTML a origem de `transform` é o
            centro da caixa e ponto. Dentro do SVG ela depende de `transform-box`,
            que é justamente o tipo de detalhe que eu não consigo testar no
            Safari do iPhone — e se errar, o rastro gira fora do anel. */}
        {!reduzido.current && (
          <div className="splash__rastro">
            <svg width={CAIXA.toFixed(4)} height={CAIXA.toFixed(4)}
                 viewBox={`0 0 ${CAIXA.toFixed(4)} ${CAIXA.toFixed(4)}`}>
              {['halo', 'nucleo'].map((parte) => (
                <circle
                  key={parte}
                  className={parte}
                  cx={CENTRO.toFixed(4)} cy={CENTRO.toFixed(4)} r={RAIO.toFixed(2)}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={`${RASTRO} ${CIRCUNF.toFixed(2)}`}
                  transform={`rotate(-90 ${CENTRO.toFixed(4)} ${CENTRO.toFixed(4)})`}
                />
              ))}
            </svg>
          </div>
        )}

        <div className="splash__texto">
          <div className={nome ? 'splash__nome is-in' : 'splash__nome'}>Weekly</div>
          <div className={nome ? 'splash__tag is-in' : 'splash__tag'}>
            rotinas · metas · progresso
          </div>
        </div>
      </div>
    </div>
  );
}
