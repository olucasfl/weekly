/**
 * Gera o kit de ícones e splashes do PWA a partir de UM master (V4).
 * Guia §3.1 (construção do anel), §3.3 (ícones), §3.4 (favicon), §3.5 (splash).
 *
 *   node scripts/gen-assets.mjs
 *
 * Saída em `web/public/`:
 *   icon-180.png       apple-touch-icon
 *   icon-192.png       purpose any
 *   icon-512.png       purpose any
 *   maskable-512.png   purpose maskable, anel recuado para os 80% centrais
 *   mono-512.svg       purpose monochrome (Android 13+ "ícones temáticos")
 *   favicon.svg        com media query interna
 *   favicon.ico        fallback 32px
 *   icon-master.svg    o master, versionado para referência
 *   splash/<w>x<h>-<tema>.png
 *
 * E reescreve os `<link rel="apple-touch-startup-image">` do `index.html` entre os
 * marcadores `splash:start` / `splash:end`, para a lista nunca sair de sincronia com
 * os arquivos que existem de verdade.
 *
 * Por que o ícone instalado é um só: o Web App Manifest não tem campo de ícone por
 * tema, o ícone é gravado no instalador no momento em que a pessoa adiciona à tela de
 * início, e as variantes escura/tingida do iOS 18 são recurso de asset catalog do
 * Xcode. PWA não alcança. Por isso o desenho é **placa violeta cheia, nunca fundo
 * transparente** — transparente fica invisível em metade dos aparelhos.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, '..', 'public');
const INDEX_HTML = path.join(here, '..', 'index.html');

/* ─── tokens que o master usa (espelham tokens.css) ───────────────────────── */
const C = {
  plate: '#5B46E5',
  plateInk: '#FFFFFF',
  coral: '#E35B3C',
  lightEmpty: '#D5CFF5',
  lightFull: '#5B46E5',
  darkEmpty: '#3A3752',
  darkFull: '#8B79FF',
  darkCoral: '#FF8468',
  darkBg: '#121119',
};

/* ─── o anel, exatamente como o guia §3.1 ─────────────────────────────────── */

/**
 * Sete arcos num viewBox de 48. `scale` desenha o mesmo anel num canvas maior sem
 * mudar a proporção traço/raio — é o que mantém a silhueta idêntica em 180 e em 512.
 */
const GAP_RATIO = 0.62;

/**
 * Comprimento do traço de um arco, já descontando as pontas arredondadas.
 *
 * Mesma fórmula de `arcDash` em src/components/WeekRing.tsx, e pelo mesmo motivo: com
 * `stroke-linecap: round` o arco desenhado mede `dash + stroke`, então o 11.8 do guia
 * faz os sete arcos se tocarem e o anel vira um círculo sólido.
 */
function arcDash(radius, stroke) {
  return Math.max(0.5, (2 * Math.PI * radius) / 7 - stroke * (1 + GAP_RATIO));
}

function ringArcs({ box = 48, radius = 17, stroke = 5.5, full = 4, coralAt = 4,
                    colorFull, colorEmpty, colorCoral, className = false }) {
  const c = box / 2;
  const dash = arcDash(radius, stroke);
  const circumference = 2 * Math.PI * radius;
  const arcs = [];
  for (let i = 0; i < 7; i++) {
    const kind = i === coralAt ? 'coral' : (i < full ? 'full' : 'empty');
    const color = kind === 'coral' ? colorCoral : kind === 'full' ? colorFull : colorEmpty;
    const attr = className
      ? `class="${kind}"`
      : `stroke="${color}"`;
    arcs.push(
      `<circle cx="${c}" cy="${c}" r="${radius.toFixed(2)}" fill="none" ${attr} `
      + `stroke-width="${stroke.toFixed(2)}" stroke-linecap="round" `
      + `stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" `
      + `transform="rotate(${(-90 + i * (360 / 7)).toFixed(4)} ${c} ${c})"/>`,
    );
  }
  return arcs.join('\n  ');
}

/** Placa violeta cheia + anel branco com o arco de hoje em coral. */
function plateIcon({ box = 512, ringFraction = 0.62, radiusPad = 0 }) {
  const radius = (box * ringFraction) / 2 - radiusPad;
  const stroke = radius * (5.5 / 17);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}">
  <rect width="${box}" height="${box}" fill="${C.plate}"/>
  ${ringArcs({
    box, radius, stroke,
    colorFull: C.plateInk,
    colorEmpty: `${C.plateInk}59`,
    colorCoral: C.coral,
  })}
</svg>`;
}

/** Monocromático: alpha só, sem placa. O sistema aplica a cor dele. */
function monoIcon(box = 512) {
  const radius = (box * 0.62) / 2;
  const stroke = radius * (5.5 / 17);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}">
  ${ringArcs({
    box, radius, stroke,
    colorFull: '#000', colorEmpty: '#000', colorCoral: '#000',
  })}
</svg>`;
}

/**
 * Favicon com a media query DENTRO do SVG — e aí sim o tema funciona.
 * Chrome e Firefox honram; Safari é inconsistente e o .ico cobre o caso.
 */
function faviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <style>
    .empty { stroke: ${C.lightEmpty} }
    .full  { stroke: ${C.lightFull} }
    .coral { stroke: ${C.coral} }
    @media (prefers-color-scheme: dark) {
      .empty { stroke: ${C.darkEmpty} }
      .full  { stroke: ${C.darkFull} }
      .coral { stroke: ${C.darkCoral} }
    }
  </style>
  ${ringArcs({ className: true })}
</svg>`;
}

/**
 * Splash do iOS. Duas por tamanho, porque o `media` do
 * `apple-touch-startup-image` aceita `prefers-color-scheme` junto das métricas.
 *
 * O claro é o momento de marca (placa violeta); o escuro não dá flash violeta na
 * cara de quem está no escuro.
 */
/*
 * A SPLASH DO iOS — E O PRIMEIRO QUADRO DA ANIMADA.
 *
 * Esta frase já foi mentira neste arquivo, então vale dizer exatamente o que
 * ela significa agora. Houve três estados:
 *
 *   1. duas aberturas diferentes — esta imagem e uma splash animada em React.
 *      O aparelho abria uma, fechava e abria outra, e a emenda aparecia;
 *   2. uma só, esta, parada. Sem emenda e sem vida;
 *   3. agora: esta imagem é o quadro 0 de `src/components/Splash.tsx`, e a
 *      animação só anda PARA FRENTE a partir dela.
 *
 * "Quadro 0" aqui é medida, não intenção: o gradiente, a aura, os sete arcos,
 * o raio, o traço e o centro (50% x 46% da altura) são os mesmos dos dois
 * lados, e a diferença medida entre a imagem e o DOM é de 1,3/255 no claro e
 * 1,9/255 no escuro — restos de antialiasing de dois rasterizadores. É por
 * isso que a troca de tela do sistema não aparece mais.
 *
 * MEXER AQUI É MEXER LÁ. Qualquer mudança de geometria ou de cor tem de
 * acontecer nos dois arquivos (e em `.splash`, em styles/app.css, que é onde
 * as cores do DOM moram). Um lado só desfaz a emenda sem erro nenhum de
 * build — o defeito aparece no telefone de quem abre o app.
 *
 * O DESENHO
 *
 * A marca VAZIA, e nada além dela. Sem cartões de mentira, sem partículas, sem
 * texto:
 *
 * 1. Uma splash fica cerca de dois segundos no ar. O que não for reconhecível
 *    nesse tempo é ruído, e quatro cartõezinhos falsos eram ruído.
 * 2. O anel é a marca — o mesmo do ícone na tela inicial e do cabeçalho do
 *    app. Antes a splash trazia o ícone ANTIGO (o calendário, `weekly-512`),
 *    enquanto a tela inicial já mostrava o anel: abrir o app trocava de marca.
 * 3. VAZIA porque a animação precisa de para onde ir. Pintar aqui os quatro
 *    arcos cheios e o de hoje obrigaria o DOM a apagá-los para redesenhá-los —
 *    e o que desaparece na emenda, aparece. Com a pista sozinha, a cor SOMA:
 *    cinco arcos se desenham por cima, um de cada vez, e nada precisa sumir.
 *    De quebra, a imagem que o sistema mostra enquanto a página carrega é a
 *    semana por preencher, que é literalmente o assunto do app.
 * 4. SEM TEXTO, e isto virou uma vantagem de projeto. O `sharp` rasteriza com
 *    as fontes do sistema, e Space Grotesk não existe na máquina de build:
 *    "Weekly" sairia numa sem-serifa qualquer. Na webview a fonte existe —
 *    então o nome é justamente o que a animação ACRESCENTA, letra por letra.
 *    Ele nunca esteve no PNG, e por isso pode aparecer sem contrariar a regra.
 *
 * A objeção do comentário mais antigo, anel sozinho podendo ler como SPINNER,
 * deixou de valer por outro motivo: ele não fica parado nem gira. Ele se
 * PREENCHE, uma vez, e para — e laço infinito em velocidade constante, que é o
 * que define um spinner, é exatamente o que ele não faz.
 *
 * Claro e escuro são desenhos DIFERENTES, não o mesmo mais claro: o iOS
 * escolhe pelo `prefers-color-scheme`, e a paleta já previa isso
 * (`lightFull`/`lightEmpty` contra `darkFull`/`darkEmpty`). Pelo mesmo motivo
 * a splash do DOM segue `prefers-color-scheme` e NÃO o tema salvo do app.
 *
 * Tudo em px de CSS vezes o `dpr`, para a marca ter o mesmo tamanho físico em
 * qualquer aparelho.
 */
function splashSvg(w, h, theme, dpr = 3) {
  const k = dpr;
  const claro = theme === 'light';

  const fundo = claro
    ? ['#FFFFFF', '#F7F5FE', '#EDE8FD']
    : ['#0A0813', '#141026', '#1D1733'];
  const aura = claro ? '#5B46E5' : '#8B79FF';
  const auraOp = claro ? 0.13 : 0.26;

  // A PISTA: os sete arcos no tom de "vazio", e só ele. Esta imagem é a semana
  // POR PREENCHER; a cor dos quatro cheios e do arco de hoje entra depois, no
  // DOM, desenhando-se um de cada vez. Pintá-la aqui faria a animação ter de
  // apagar para redesenhar — e o que desaparece na emenda, aparece.
  //
  // `lightEmpty` (#D5CFF5) some num fundo quase branco: o anel perdia a forma
  // fechada e virava três riscos soltos. Um tom abaixo resolve.
  const pista = claro ? '#BFB4EE' : C.darkEmpty;

  // raio 66px de CSS: ~1/3 da largura num iPhone, o tamanho em que uma marca
  // lê como marca e não como indicador de carregamento
  const raio = 66 * k;
  const traco = raio * (5.5 / 17);   // a mesma proporção do ícone
  const caixa = (raio + traco) * 2;

  const cx = w / 2;
  const cy = h * 0.46;               // um pouco acima do meio: o olho lê o
                                     // centro ótico um tanto acima do geométrico

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="fundo" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="${fundo[0]}"/>
      <stop offset="0.55" stop-color="${fundo[1]}"/>
      <stop offset="1" stop-color="${fundo[2]}"/>
    </linearGradient>
    <radialGradient id="aura">
      <stop offset="0" stop-color="${aura}" stop-opacity="${auraOp}"/>
      <stop offset="0.55" stop-color="${aura}" stop-opacity="${(auraOp * 0.32).toFixed(3)}"/>
      <stop offset="1" stop-color="${aura}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="${w}" height="${h}" fill="url(#fundo)"/>
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(raio * 3.1).toFixed(1)}" fill="url(#aura)"/>

  <g transform="translate(${(cx - caixa / 2).toFixed(1)} ${(cy - caixa / 2).toFixed(1)})">
  ${ringArcs({
    box: caixa,
    radius: raio,
    stroke: traco,
    colorFull: pista,
    colorEmpty: pista,
    colorCoral: pista,
  })}
  </g>
</svg>`;
}

/**
 * Os tamanhos de tela do iOS, em pontos CSS × densidade. Catorze entradas × dois
 * temas = 28 PNGs; é o custo honesto de ter splash tematizada, e o guia já avisa.
 */
const SPLASH = [
  { w: 320,  h: 568,  dpr: 2 },  // iPhone SE 1ª geração
  { w: 375,  h: 667,  dpr: 2 },  // 8, SE 2/3
  { w: 414,  h: 736,  dpr: 3 },  // 8 Plus
  { w: 375,  h: 812,  dpr: 3 },  // X, XS, 11 Pro, 12/13 mini
  { w: 414,  h: 896,  dpr: 2 },  // XR, 11
  { w: 414,  h: 896,  dpr: 3 },  // XS Max, 11 Pro Max
  { w: 390,  h: 844,  dpr: 3 },  // 12, 13, 14, 16e  ← o alvo principal
  { w: 393,  h: 852,  dpr: 3 },  // 14 Pro, 15, 16
  { w: 402,  h: 874,  dpr: 3 },  // 16 Pro
  { w: 428,  h: 926,  dpr: 3 },  // 12/13 Pro Max, 14 Plus
  { w: 430,  h: 932,  dpr: 3 },  // 14 Pro Max, 15/16 Plus
  { w: 440,  h: 956,  dpr: 3 },  // 16 Pro Max
  { w: 768,  h: 1024, dpr: 2 },  // iPad / iPad mini
  { w: 1024, h: 1366, dpr: 2 },  // iPad Pro 12.9"
];

/* ─── execução ────────────────────────────────────────────────────────────── */

async function png(svg, size, file) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(file);
}

async function main() {
  await mkdir(PUBLIC, { recursive: true });
  await mkdir(path.join(PUBLIC, 'splash'), { recursive: true });

  const master = plateIcon({ box: 512 });
  await writeFile(path.join(PUBLIC, 'icon-master.svg'), master, 'utf8');

  // `any`: placa cheia, anel a 62% — o desenho que funciona em tela clara e escura
  await png(master, 512, path.join(PUBLIC, 'icon-512.png'));
  await png(master, 192, path.join(PUBLIC, 'icon-192.png'));
  await png(master, 180, path.join(PUBLIC, 'icon-180.png'));

  // `maskable`: anel recuado para os 80% centrais, placa cheia até a borda. Como o
  // anel já é redondo, a máscara do launcher não tem o que cortar.
  await png(plateIcon({ box: 512, ringFraction: 0.46 }), 512,
    path.join(PUBLIC, 'maskable-512.png'));

  await writeFile(path.join(PUBLIC, 'mono-512.svg'), monoIcon(512), 'utf8');
  await writeFile(path.join(PUBLIC, 'favicon.svg'), faviconSvg(), 'utf8');

  // .ico de 32px: é o fallback do Safari, que não é consistente com a media query
  // interna do SVG. Não vale brigar — é um favicon.
  await sharp(Buffer.from(master)).resize(32, 32).png().toFile(path.join(PUBLIC, 'favicon.ico'));

  /*
   * O NOME CARREGA UM HASH DO DESENHO. Não é capricho: o iOS guarda a
   * `apple-touch-startup-image` junto com o app instalado e NÃO a rebusca quando
   * o conteúdo muda no mesmo endereço. Depois do redesenho de dez/2026 o iPhone
   * seguiu abrindo a splash velha — fundo chapado, anel e "Weekly" —, e logo
   * depois a animada, nova: duas aberturas diferentes, uma atrás da outra.
   *
   * Com o hash no nome, mudar o desenho muda o endereço, e o iOS é obrigado a
   * baixar. O `index.html` é reescrito junto, então os dois nunca desencontram.
   */
  const marca = createHash('sha256')
    .update(splashSvg(1179, 2556, 'dark', 3) + splashSvg(1179, 2556, 'light', 3))
    .digest('hex').slice(0, 8);

  // As de outro hash saem: 28 PNGs por versão viram peso morto no repositório.
  const pasta = path.join(PUBLIC, 'splash');
  for (const antigo of await readdir(pasta)) {
    if (!antigo.includes(`.${marca}.`)) await rm(path.join(pasta, antigo));
  }

  const links = [];
  for (const { w, h, dpr } of SPLASH) {
    for (const theme of ['light', 'dark']) {
      const file = `${w}x${h}@${dpr}-${theme}.${marca}.png`;
      await sharp(Buffer.from(splashSvg(w * dpr, h * dpr, theme, dpr)))
        .png({ compressionLevel: 9 })
        .toFile(path.join(PUBLIC, 'splash', file));
      links.push(
        `    <link rel="apple-touch-startup-image"\n`
        + `          media="(prefers-color-scheme: ${theme}) and (device-width: ${w}px)`
        + ` and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr})"\n`
        + `          href="/splash/${file}" />`,
      );
    }
  }

  // Reescreve a lista no index.html entre os marcadores.
  const html = await readFile(INDEX_HTML, 'utf8');
  const start = '<!-- splash:start -->';
  const end = '<!-- splash:end -->';
  const a = html.indexOf(start);
  const b = html.indexOf(end);
  if (a === -1 || b === -1) {
    throw new Error('index.html precisa dos marcadores splash:start / splash:end');
  }
  const next = html.slice(0, a + start.length)
    + '\n' + links.join('\n') + '\n    '
    + html.slice(b);
  await writeFile(INDEX_HTML, next, 'utf8');

  console.log(
    `ícones: 5 arquivos · favicon: 2 · splash: ${SPLASH.length * 2} `
    + `· links no index.html: ${links.length} · versão: ${marca}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
