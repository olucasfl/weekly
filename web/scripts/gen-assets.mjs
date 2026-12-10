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
function splashSvg(w, h, theme) {
  const S = Math.min(w, h);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // O mesmo gradiente do splash animado. No escuro ele é mais fundo: a tela abre
  // no escuro e um roxo claro na cara às 23h é agressão, não marca.
  const g = theme === 'light'
    ? ['#130728', '#2D1065', '#5B21B6', '#7C3AED']
    : ['#08031A', '#180939', '#331578', '#451990'];

  const font = 'DM Sans, Helvetica Neue, Helvetica, Arial, sans-serif';

  /* ── bloco central: ícone, palavra, assinatura ── */
  const tile = S * 0.255;
  const tileR = tile * 0.265;
  const titleSize = S * 0.125;
  const subSize = S * 0.0305;
  const gap1 = S * 0.058;
  const gap2 = S * 0.020;

  const grupoH = tile + gap1 + titleSize + gap2 + subSize;
  const topo = h / 2 - grupoH / 2;
  const cx = w / 2;
  const tileX = cx - tile / 2;
  const tileCy = topo + tile / 2;

  /* ── o anel dentro da placa, na proporção do guia §3.1 ── */
  const raio = tile * 0.265;
  const traco = raio * (5.5 / 17);
  const dash = arcDash(raio, traco);
  const volta = 2 * Math.PI * raio;
  const arcos = [];
  for (let i = 0; i < 7; i++) {
    const cor = i === 4 ? C.coral : i < 4 ? '#FFFFFF' : '#FFFFFF66';
    arcos.push(
      `<circle cx="${cx.toFixed(1)}" cy="${tileCy.toFixed(1)}" r="${raio.toFixed(2)}" fill="none" `
      + `stroke="${cor}" stroke-width="${traco.toFixed(2)}" stroke-linecap="round" `
      + `stroke-dasharray="${dash.toFixed(2)} ${volta.toFixed(2)}" `
      + `transform="rotate(${(-90 + i * (360 / 7)).toFixed(3)} ${cx.toFixed(1)} ${tileCy.toFixed(1)})"/>`,
    );
  }

  /* ── os quatro cartões, com os mesmos rótulos do animado ── */
  const pw = S * 0.405;
  const ph = S * 0.113;
  const pr = ph * 0.26;
  const rotulo = S * 0.0345;
  const legenda = S * 0.0275;

  function cartao(x, y, rot, label, sub, cor) {
    const dot = ph * 0.105;
    const dx = x + ph * 0.30;
    const dy = y + ph / 2;
    const tx = dx + ph * 0.26;
    const box = ph * 0.33;
    const bx = x + pw - box - ph * 0.26;
    const by = y + (ph - box) / 2;
    return `
  <g transform="rotate(${rot} ${(x + pw / 2).toFixed(1)} ${(y + ph / 2).toFixed(1)})">
    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}"
          rx="${pr.toFixed(1)}" fill="#FFFFFF14" stroke="#FFFFFF24" stroke-width="${(S * 0.0022).toFixed(2)}"/>
    <circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${(dot * 2.1).toFixed(1)}" fill="${cor}" opacity="0.22"/>
    <circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${dot.toFixed(1)}" fill="${cor}"/>
    <text x="${tx.toFixed(1)}" y="${(dy - ph * 0.045).toFixed(1)}" fill="#FFFFFFED"
          font-family="${font}" font-weight="700" font-size="${rotulo.toFixed(1)}">${esc(label)}</text>
    <text x="${tx.toFixed(1)}" y="${(dy + ph * 0.285).toFixed(1)}" fill="#FFFFFF70"
          font-family="${font}" font-weight="400" font-size="${legenda.toFixed(1)}">${esc(sub)}</text>
    <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${box.toFixed(1)}" height="${box.toFixed(1)}"
          rx="${(box * 0.28).toFixed(1)}" fill="${cor}22" stroke="${cor}66" stroke-width="${(S * 0.002).toFixed(2)}"/>
    <polyline points="${(bx + box * 0.24).toFixed(1)},${(by + box * 0.52).toFixed(1)} ${(bx + box * 0.43).toFixed(1)},${(by + box * 0.71).toFixed(1)} ${(bx + box * 0.77).toFixed(1)},${(by + box * 0.3).toFixed(1)}"
              fill="none" stroke="${cor}" stroke-width="${(box * 0.13).toFixed(2)}"
              stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
  }

  const m = S * 0.028;
  const cartoes = [
    cartao(m, h * 0.145, -8, 'Exercitar', 'Seg · Ter · Qui', '#A78BFA'),
    cartao(w - pw - m, h * 0.192, 6, 'Estudar', 'Toda semana', '#60A5FA'),
    cartao(m, h * 0.745, -5, 'Reunião', 'Hoje · 14h', '#F43F5E'),
    cartao(w - pw - m, h * 0.792, 7, 'Academia', 'Sáb · Dom', '#34D399'),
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
    <radialGradient id="halo"><stop offset="0" stop-color="#A78BFA" stop-opacity="0.50"/><stop offset="0.7" stop-color="#A78BFA" stop-opacity="0"/></radialGradient>
    <linearGradient id="placa" x1="0" y1="0" x2="0.3" y2="1">
      <stop offset="0" stop-color="#7C5CFF"/>
      <stop offset="1" stop-color="${C.plate}"/>
    </linearGradient>
  </defs>

  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  <circle cx="${(w * 0.92).toFixed(0)}" cy="${(h * 0.08).toFixed(0)}" r="${(S * 0.62).toFixed(0)}" fill="url(#b1)"/>
  <circle cx="${(w * 0.06).toFixed(0)}" cy="${(h * 0.88).toFixed(0)}" r="${(S * 0.55).toFixed(0)}" fill="url(#b2)"/>
  <circle cx="${(w * 0.52).toFixed(0)}" cy="${(h * 0.50).toFixed(0)}" r="${(S * 0.40).toFixed(0)}" fill="url(#b3)"/>
${cartoes}

  <circle cx="${cx.toFixed(1)}" cy="${tileCy.toFixed(1)}" r="${(tile * 1.15).toFixed(1)}" fill="url(#halo)"/>
  <circle cx="${cx.toFixed(1)}" cy="${tileCy.toFixed(1)}" r="${(tile * 0.93).toFixed(1)}" fill="none" stroke="#FFFFFF1A" stroke-width="${(S * 0.0024).toFixed(2)}"/>
  <circle cx="${cx.toFixed(1)}" cy="${tileCy.toFixed(1)}" r="${(tile * 1.22).toFixed(1)}" fill="none" stroke="#FFFFFF12" stroke-width="${(S * 0.002).toFixed(2)}"/>

  <rect x="${tileX.toFixed(1)}" y="${topo.toFixed(1)}" width="${tile.toFixed(1)}" height="${tile.toFixed(1)}"
        rx="${tileR.toFixed(1)}" fill="url(#placa)"/>
  ${arcos.join('\n  ')}

  <text x="${cx.toFixed(1)}" y="${(topo + tile + gap1 + titleSize * 0.76).toFixed(1)}" fill="#FFFFFF"
        font-family="${font}" font-weight="800" font-size="${titleSize.toFixed(1)}"
        letter-spacing="${(-titleSize * 0.045).toFixed(2)}" text-anchor="middle">Weekly</text>
  <text x="${cx.toFixed(1)}" y="${(topo + tile + gap1 + titleSize + gap2 + subSize).toFixed(1)}" fill="#FFFFFF7A"
        font-family="${font}" font-weight="400" font-size="${subSize.toFixed(1)}"
        letter-spacing="${(subSize * 0.11).toFixed(2)}" text-anchor="middle">WEEKLY PLANNER</text>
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
    .update(splashSvg(1179, 2556, 'dark') + splashSvg(1179, 2556, 'light'))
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
      await sharp(Buffer.from(splashSvg(w * dpr, h * dpr, theme)))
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
