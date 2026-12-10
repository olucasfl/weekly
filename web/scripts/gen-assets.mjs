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
/**
 * A splash estática é o PRIMEIRO QUADRO da splash animada (`SplashScreen.tsx`),
 * não um desenho à parte.
 *
 * O iOS mostra este PNG enquanto o bundle carrega, e só então o React entra. Com
 * dois desenhos diferentes, a pessoa via duas telas de abertura seguidas — uma
 * placa chapada e depois uma cena roxa com cartões. Pior: o anel sozinho no meio
 * de um fundo liso lê como SPINNER, e um spinner que não gira passa a sensação de
 * travado justo no instante em que o app ainda não pode responder.
 *
 * Mesmo gradiente, mesmo ícone, mesmos quatro cartões, mesmas posições. A troca do
 * PNG para o React deixa de ser um corte e vira continuação: o que se move é só o
 * que estava parado.
 *
 * Sem animação aqui, de propósito — PNG não anima, e um APNG não é aceito em
 * `apple-touch-startup-image`.
 */
/*
 * O ÍCONE, em base64, para entrar dentro do SVG.
 *
 * A splash animada mostra `/weekly-512.png` na placa; esta desenhava um anel
 * no mesmo lugar. Era essa, e só essa, a diferença entre as duas — mesmos
 * cartões, mesmos rótulos, mesmas cores, até as mesmas inclinações. Mas é a
 * peça do meio, a que o olho procura, então o iPhone abria uma imagem e
 * trocava por outra meio segundo depois: as "duas splashes".
 */
let ICONE = null;

/*
 * A SPLASH ESTÁTICA DO iOS É O PRIMEIRO QUADRO DA ANIMADA.
 *
 * Isto estava escrito na spec e não era verdade. A `SplashScreen` põe o ícone
 * do app na placa do meio; esta desenhava um ANEL no mesmo lugar, e os cartões
 * saíam mais largos e mais baixos. O iPhone abria uma imagem e trocava por
 * outra meio segundo depois — as "duas splashes" de que o usuário reclamou.
 *
 * Agora as medidas não são estimadas: foram LIDAS do DOM da animada rodando a
 * 393×852 (`getBoundingClientRect`), e entram aqui em px de CSS multiplicados
 * pelo `dpr`. Mexeu numa? Meça de novo, não ajuste no olho.
 *
 * O que não dá para igualar: a fonte. O `sharp` rasteriza com as fontes do
 * sistema, e DM Sans não está instalada na máquina de build — o texto sai numa
 * sem-serifa próxima. Some em meio segundo de tela, e o resto bate.
 */
function splashSvg(w, h, theme, dpr = 3) {
  const k = dpr;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // No escuro o gradiente é mais fundo: a tela abre no escuro e um roxo claro
  // na cara às 23h é agressão, não marca.
  const g = theme === 'light'
    ? ['#130728', '#2D1065', '#5B21B6', '#7C3AED']
    : ['#08031A', '#180939', '#331578', '#451990'];

  const font = 'DM Sans, Helvetica Neue, Helvetica, Arial, sans-serif';
  const S = Math.min(w, h);

  /* ── bloco central ──
     logo 96×96 raio 26 · "Weekly" 2.6rem · "WEEKLY PLANNER" 0.82rem.
     As caixas de linha (66,5 e 21) vêm do line-height 1.6 do projeto: usar o
     tamanho da fonte no lugar delas desalinhava o bloco inteiro em 33px. */
  const tile = 96 * k;
  const tileR = 26 * k;
  const fTitulo = 41.6 * k;
  const fSub = 13.12 * k;
  const grupoH = (96 + 22 + 66.5 + 7 + 21) * k;

  const topo = h / 2 - grupoH / 2;
  const cx = w / 2;
  const tileX = cx - tile / 2;
  const tileCy = topo + tile / 2;

  // Linha de base = topo da caixa + meia-entrelinha + ascendente (~0,76em).
  const baseTitulo = topo + (96 + 22) * k + ((66.5 - 41.6) / 2 + 41.6 * 0.76) * k;
  const baseSub = topo + (96 + 22 + 66.5 + 7) * k + ((21 - 13.12) / 2 + 13.12 * 0.76) * k;

  /* ── os quatro cartões ── */
  const pw = 138 * k;   // medidos: 134 a 140, conforme o texto de cada um
  const ph = 58.6 * k;
  const pr = 13 * k;

  function cartao(x, y, rot, label, sub, cor) {
    const cxc = x + pw / 2;
    const cyc = y + ph / 2;
    const dotCx = x + 18 * k;      // 1 de borda + 13 de padding + metade de 8
    const tx = x + 31 * k;         // + 8 do ponto + 9 de gap
    const box = 19 * k;
    const bx = x + pw - 33 * k;
    return `
  <g transform="rotate(${rot} ${cxc.toFixed(1)} ${cyc.toFixed(1)})">
    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}"
          rx="${pr.toFixed(1)}" fill="#FFFFFF14" stroke="#FFFFFF1F" stroke-width="${k.toFixed(2)}"/>
    <circle cx="${dotCx.toFixed(1)}" cy="${cyc.toFixed(1)}" r="${(8 * k).toFixed(1)}" fill="${cor}" opacity="0.20"/>
    <circle cx="${dotCx.toFixed(1)}" cy="${cyc.toFixed(1)}" r="${(4 * k).toFixed(1)}" fill="${cor}"/>
    <text x="${tx.toFixed(1)}" y="${(y + 23.4 * k).toFixed(1)}" fill="#FFFFFFED"
          font-family="${font}" font-weight="700" font-size="${(12.64 * k).toFixed(1)}">${esc(label)}</text>
    <text x="${tx.toFixed(1)}" y="${(y + 43.1 * k).toFixed(1)}" fill="#FFFFFF6B"
          font-family="${font}" font-weight="400" font-size="${(10.24 * k).toFixed(1)}">${esc(sub)}</text>
    <rect x="${bx.toFixed(1)}" y="${(cyc - box / 2).toFixed(1)}" width="${box.toFixed(1)}" height="${box.toFixed(1)}"
          rx="${(5 * k).toFixed(1)}" fill="${cor}22" stroke="${cor}55" stroke-width="${k.toFixed(2)}"/>
    <polyline points="${(bx + box * 0.24).toFixed(1)},${(cyc - box * 0.02).toFixed(1)} ${(bx + box * 0.42).toFixed(1)},${(cyc + box * 0.16).toFixed(1)} ${(bx + box * 0.76).toFixed(1)},${(cyc - box * 0.24).toFixed(1)}"
              fill="none" stroke="${cor}" stroke-width="${(1.9 * k).toFixed(2)}"
              stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
  }

  // As posições são as da animada: % da tela para o canto, px para o tamanho.
  const cartoes = [
    cartao(0.03 * w, 0.14 * h, -8, 'Exercitar', 'Seg · Ter · Qui', '#A78BFA'),
    cartao(w - 0.03 * w - pw, 0.18 * h, 6, 'Estudar', 'Toda semana', '#60A5FA'),
    cartao(0.02 * w, h - 0.24 * h - ph, -5, 'Reunião', 'Hoje · 14h', '#F43F5E'),
    cartao(w - 0.02 * w - pw, h - 0.21 * h - ph, 7, 'Academia', 'Sáb · Dom', '#34D399'),
  ].join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.62" y2="1">
      <stop offset="0" stop-color="${g[0]}"/>
      <stop offset="0.40" stop-color="${g[1]}"/>
      <stop offset="0.80" stop-color="${g[2]}"/>
      <stop offset="1" stop-color="${g[3]}"/>
    </linearGradient>
    <radialGradient id="b1"><stop offset="0" stop-color="#8B5CF6" stop-opacity="0.42"/><stop offset="0.65" stop-color="#8B5CF6" stop-opacity="0"/></radialGradient>
    <radialGradient id="b2"><stop offset="0" stop-color="#A78BFA" stop-opacity="0.28"/><stop offset="0.65" stop-color="#A78BFA" stop-opacity="0"/></radialGradient>
    <radialGradient id="b3"><stop offset="0" stop-color="#6366F1" stop-opacity="0.22"/><stop offset="0.65" stop-color="#6366F1" stop-opacity="0"/></radialGradient>
    <radialGradient id="halo"><stop offset="0" stop-color="#A78BFA" stop-opacity="0.42"/><stop offset="0.7" stop-color="#A78BFA" stop-opacity="0"/></radialGradient>
    <clipPath id="placaRecorte">
      <rect x="${tileX.toFixed(1)}" y="${topo.toFixed(1)}" width="${tile.toFixed(1)}"
            height="${tile.toFixed(1)}" rx="${tileR.toFixed(1)}"/>
    </clipPath>
  </defs>

  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <circle cx="${(w * 0.92).toFixed(0)}" cy="${(h * 0.08).toFixed(0)}" r="${(S * 0.62).toFixed(0)}" fill="url(#b1)"/>
  <circle cx="${(w * 0.06).toFixed(0)}" cy="${(h * 0.88).toFixed(0)}" r="${(S * 0.55).toFixed(0)}" fill="url(#b2)"/>
  <circle cx="${(w * 0.52).toFixed(0)}" cy="${(h * 0.50).toFixed(0)}" r="${(S * 0.40).toFixed(0)}" fill="url(#b3)"/>

  <circle cx="${cx.toFixed(1)}" cy="${(h / 2).toFixed(1)}" r="${(90 * k).toFixed(1)}" fill="none" stroke="#A78BFA38" stroke-width="${(1.5 * k).toFixed(2)}"/>
  <circle cx="${cx.toFixed(1)}" cy="${(h / 2).toFixed(1)}" r="${(140 * k).toFixed(1)}" fill="none" stroke="#A78BFA20" stroke-width="${(1.5 * k).toFixed(2)}"/>
${cartoes}

  <circle cx="${cx.toFixed(1)}" cy="${tileCy.toFixed(1)}" r="${(tile * 1.05).toFixed(1)}" fill="url(#halo)"/>
  <image href="${ICONE}" x="${tileX.toFixed(1)}" y="${topo.toFixed(1)}"
         width="${tile.toFixed(1)}" height="${tile.toFixed(1)}"
         clip-path="url(#placaRecorte)" preserveAspectRatio="xMidYMid slice"/>

  <text x="${cx.toFixed(1)}" y="${baseTitulo.toFixed(1)}" fill="#FFFFFF"
        font-family="${font}" font-weight="800" font-size="${fTitulo.toFixed(1)}"
        letter-spacing="${(-fTitulo * 0.045).toFixed(2)}" text-anchor="middle">Weekly</text>
  <text x="${cx.toFixed(1)}" y="${baseSub.toFixed(1)}" fill="#FFFFFF7A"
        font-family="${font}" font-weight="400" font-size="${fSub.toFixed(1)}"
        letter-spacing="${(fSub * 0.11).toFixed(2)}" text-anchor="middle">WEEKLY PLANNER</text>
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
  // O ícone entra embutido: o SVG vai para o `sharp` como texto, sem disco.
  ICONE = 'data:image/png;base64,'
    + (await readFile(path.join(PUBLIC, 'weekly-512.png'))).toString('base64');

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
