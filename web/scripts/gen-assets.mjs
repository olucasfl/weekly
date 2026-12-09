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
import { mkdir, readFile, writeFile } from 'node:fs/promises';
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
function splashSvg(w, h, theme) {
  const bg = theme === 'light' ? C.plate : C.darkBg;
  const full = theme === 'light' ? C.plateInk : C.darkFull;
  const empty = theme === 'light' ? `${C.plateInk}59` : C.darkEmpty;
  const coral = theme === 'light' ? C.coral : C.darkCoral;
  const word = theme === 'light' ? C.plateInk : '#FFFFFF';

  const ringBox = Math.round(Math.min(w, h) * 0.3);
  const radius = (ringBox * 0.86) / 2;
  const stroke = radius * (5.5 / 17);
  const cx = w / 2;
  const cy = h / 2 - ringBox * 0.3;
  const fontSize = Math.round(ringBox * 0.3);

  const dash = arcDash(radius, stroke);
  const circumference = 2 * Math.PI * radius;
  const arcs = [];
  for (let i = 0; i < 7; i++) {
    const color = i === 4 ? coral : i < 4 ? full : empty;
    arcs.push(
      `<circle cx="${cx}" cy="${cy}" r="${radius.toFixed(2)}" fill="none" stroke="${color}" `
      + `stroke-width="${stroke.toFixed(2)}" stroke-linecap="round" `
      + `stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}" `
      + `transform="rotate(${(-90 + i * (360 / 7)).toFixed(4)} ${cx} ${cy})"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bg}"/>
  ${arcs.join('\n  ')}
  <text x="${cx}" y="${(cy + ringBox * 0.78).toFixed(0)}" fill="${word}"
        font-family="Space Grotesk, Helvetica, Arial, sans-serif" font-weight="600"
        font-size="${fontSize}" letter-spacing="${(-fontSize * 0.045).toFixed(2)}"
        text-anchor="middle">Weekly</text>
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

  const links = [];
  for (const { w, h, dpr } of SPLASH) {
    for (const theme of ['light', 'dark']) {
      const file = `${w}x${h}@${dpr}-${theme}.png`;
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
    + `· links no index.html: ${links.length}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
