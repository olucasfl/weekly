/**
 * A SPLASH DO APP — e ela é a MESMA que o iOS já desenhou.
 *
 * O histórico desta tela é um histórico de erro meu, e vale escrever para não se
 * repetir. Primeiro havia duas aberturas: a `apple-touch-startup-image`, que o
 * sistema mostra ao tocar no atalho, e uma splash animada em React logo depois.
 * Por mais que eu igualasse gradiente, ícone e medidas, a emenda aparecia — "abre
 * um, fecha e abre outro". Apaguei a animada; ficou uma só, correta e PARADA.
 * Também não servia.
 *
 * A saída não é escolher entre as duas. É que a imagem do sistema seja o
 * PRIMEIRO QUADRO desta — e aqui isso é afirmação verificável, não figura de
 * retórica:
 *
 *   - o fundo é o mesmo gradiente de três paradas, no mesmo ângulo (§ app.css);
 *   - a aura é o mesmo `radial-gradient`, no mesmo raio (204,6px);
 *   - a pista é o MESMO anel de sete arcos, com raio 66, traço 21,35 e as mesmas
 *     sete rotações — as constantes abaixo repetem a fórmula de
 *     `scripts/gen-assets.mjs`, que é quem gera o PNG;
 *   - o centro fica em 50% × 46vh, como o `cy = h * 0.46` do PNG. Em standalone
 *     o iOS entrega a tela inteira à webview, então `100vh` é a altura do
 *     aparelho: o mesmo 46%.
 *
 * A REGRA: A ANIMAÇÃO SÓ SOMA. Com o quadro 0 igual, a troca de tela do sistema
 * é invisível — mas só enquanto nada que está no PNG sumir. Qualquer coisa que
 * precise desaparecer para depois voltar recria o defeito das duas aberturas.
 *
 * É por isso que o PNG é a semana POR PREENCHER: os sete arcos no tom de vazio,
 * e nada mais. Assim os quatro cheios e o arco de hoje podem se DESENHAR por
 * cima, um de cada vez, em sentido horário — que é a animação que esta tela
 * existe para fazer — sem que nada tenha de ser apagado antes.
 *
 * O QUE ACONTECE
 *
 *   arcos     cinco arcos coloridos se desenham sobre a pista, 110ms um depois
 *             do outro, cada um crescendo do comprimento zero ao arco inteiro.
 *             A pista não se mexe nunca.
 *   brilho    um halo mais apertado nasce em zero atrás da marca. Aparecer é
 *             somar; a aura do PNG não pode CLAREAR (já está em opacidade 1),
 *             só crescer — e cresce.
 *   nome      "Weekly", letra por letra, cada uma subindo e saindo de um
 *             desfoque. Nunca esteve no PNG, e nem podia: o `sharp` rasteriza
 *             com as fontes do sistema e Space Grotesk não existe na máquina de
 *             build. Na webview existe.
 *   saída     o conjunto cresce 4,5% e o fundo se apaga, abrindo para o app, que
 *             já está montado e carregado por baixo.
 *
 * O NOME ESPERA A FONTE. `@fontsource` serve com `font-display: swap`: se a
 * Space Grotesk chegar depois do nome aparecer, o glifo troca na cara da pessoa.
 * Então o nome só abre quando a fonte está pronta — com teto, porque esperar
 * fonte para sempre é pior do que uma sem-serifa qualquer por um segundo.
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

const GIRO = (i: number) => -90 + i * (360 / 7);

/** A pista: os sete, parados, iguais aos do PNG. */
const PISTA = Array.from({ length: 7 }, (_, i) => GIRO(i));

/**
 * Os que ganham cor, na ordem em que se desenham. `full: 4, coralAt: 4` do
 * gerador: 0–3 cheios, 4 é hoje, 5–6 ficam vazios — e por ficarem vazios, não
 * entram aqui: eles JÁ são a pista.
 */
const COLORIDOS = [0, 1, 2, 3, 4].map((i) => ({
  tipo: i === 4 ? 'coral' : 'cheio',
  giro: GIRO(i),
}));

const ARCO_ESPERA = 120;   // depois da emenda, um respiro antes do primeiro
const ARCO_PASSO = 110;    // de um arco para o próximo
const LETRA_PASSO = 55;    // de uma letra para a próxima

const NOME = 'Weekly';

/* ─── a coreografia, em ms ────────────────────────────────────────────────────

   `nomeMin`/`nomeTeto` cercam a espera pela fonte; `espera` e `fundido` contam
   A PARTIR DO NOME TER ABERTO, não do começo. Essa é a diferença entre uma
   splash de relógio e uma que sai quando está pronta: numa rede ruim a fonte
   atrasa, e com tempo fixo a saída começaria antes do nome terminar de entrar.

   `nomeMin` de 900ms não é folga: o último arco começa em 120 + 4 × 110 = 560 e
   leva 420 para fechar o anel. O nome entra quando a marca está inteira.

   `espera` cobre as seis letras (5 × 55 de atraso + 480 de cada uma) e ainda
   deixa ~200ms de respiro antes de a tela começar a sair.

   Os números conversam com os `animation-delay` de app.css. */

const PLENO = { nomeMin: 900, nomeTeto: 1300, espera: 950, fundido: 460 };

/** Movimento reduzido não é "nada acontece": é o mesmo sem deslocamento, e curto. */
const CURTO = { nomeMin: 320, nomeTeto: 700, espera: 420, fundido: 320 };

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

    // A BUSCA DA FONTE COMEÇA AGORA, não em `nomeMin`. São 900ms de vantagem de
    // graça, e numa rede ruim é o que decide se o nome sai na fonte certa.
    // `nomeMin` não é quando se pede a fonte: é o piso de quando o nome entra.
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

  const comum = {
    cx: CENTRO.toFixed(4),
    cy: CENTRO.toFixed(4),
    r: RAIO.toFixed(2),
    fill: 'none',
    strokeWidth: TRACO.toFixed(2),
    strokeLinecap: 'round' as const,
  };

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
            {PISTA.map((giro) => (
              <circle
                key={`pista-${giro}`}
                className="pista"
                {...comum}
                strokeDasharray={`${DASH.toFixed(2)} ${CIRCUNF.toFixed(2)}`}
                transform={`rotate(${giro.toFixed(4)} ${CENTRO.toFixed(4)} ${CENTRO.toFixed(4)})`}
              />
            ))}

            {COLORIDOS.map((arco, i) => (
              <circle
                key={`cor-${arco.giro}`}
                className={`cor ${arco.tipo}`}
                {...comum}
                // O comprimento sai do CSS (`splash-arco`), que o faz crescer de
                // zero até aqui. O atributo é o destino, e o que vale se a
                // animação não rodar.
                strokeDasharray={`${DASH.toFixed(2)} ${CIRCUNF.toFixed(2)}`}
                transform={`rotate(${arco.giro.toFixed(4)} ${CENTRO.toFixed(4)} ${CENTRO.toFixed(4)})`}
                style={{ animationDelay: `${ARCO_ESPERA + i * ARCO_PASSO}ms` }}
              />
            ))}
          </svg>
        </div>

        {/* Letra a letra. O atraso vai no `style` e não em `nth-child` porque
            quem manda é o comprimento da palavra, não a folha de estilo — e
            `!important` em movimento reduzido ainda ganha do inline. */}
        <div className={nome ? 'splash__nome is-in' : 'splash__nome'}>
          {[...NOME].map((letra, i) => (
            <span
              key={`${letra}-${i}`}
              className="splash__letra"
              style={{ animationDelay: `${i * LETRA_PASSO}ms` }}
            >
              {letra}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
