/**
 * Checagem de contraste dos dois temas (V7). Guia §11.1, §12.3.
 *
 *   node scripts/check-contrast.mjs
 *
 * Lê `src/styles/tokens.css`, extrai os dois blocos de tema e testa os pares que
 * importam. Um par reprovado = build vermelho. É a única forma de os dois temas não
 * degradarem com o tempo: o olho não mede 4,5:1 e a frase "foi escolhido para passar"
 * não é verificação.
 *
 * Mínimos (WCAG 2.2 AA):
 *   texto normal                       4,5:1
 *   texto ≥24px, ou ≥19px bold         3:1
 *   borda de controle, ícone funcional 3:1
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hex } from 'wcag-contrast';

const here = path.dirname(fileURLToPath(import.meta.url));
const TOKENS = path.join(here, '..', 'src', 'styles', 'tokens.css');

/** Extrai `--nome: #hex` de um bloco delimitado por um seletor. */
function parseBlock(css, selector) {
  const i = css.indexOf(selector);
  if (i === -1) throw new Error(`seletor não encontrado em tokens.css: ${selector}`);
  const open = css.indexOf('{', i);
  const close = css.indexOf('\n}', open);
  const body = css.slice(open, close);
  const out = {};
  for (const m of body.matchAll(/--([\w-]+)\s*:\s*(#[0-9A-Fa-f]{3,8})\s*;/g)) {
    out[m[1]] = m[2];
  }
  return out;
}

/**
 * Os pares. `min` é o mínimo exigido; `note` explica por que o par existe, para quem
 * for mexer num tom daqui a seis meses.
 */
const PAIRS = [
  // texto normal sobre cada superfície
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surface-2', 4.5],
  ['text-dim', 'bg', 4.5],
  ['text-dim', 'surface', 4.5],
  ['text-dim', 'surface-2', 4.5],
  // o par que mais reprova: rótulo de 11px em cinza. 4,5:1 sem exceção — §11.1
  ['text-faint', 'bg', 4.5],
  ['text-faint', 'surface', 4.5],
  ['text-faint', 'surface-2', 4.5],

  // acento
  ['on-accent', 'accent', 4.5],
  ['accent-ink', 'accent-soft', 4.5],
  ['accent', 'bg', 3],          // ícone e borda de controle
  ['accent', 'surface', 3],

  // semântica: tinta sobre a superfície suave dela
  ['ok-ink', 'ok-soft', 4.5],
  ['warn-ink', 'warn-soft', 4.5],
  ['err-ink', 'err-soft', 4.5],
  ['info-ink', 'info-soft', 4.5],
  // e a cor cheia como ícone/borda
  ['ok', 'surface', 3],
  ['warn', 'surface', 3],
  ['err', 'surface', 3],
  // barra do evento sem categoria: elemento gráfico, 3:1
  ['event', 'surface', 3],
  ['event', 'bg', 3],

  // categorias sobre a soft delas
  ['cat-saude', 'cat-saude-soft', 3],
  ['cat-trabalho', 'cat-trabalho-soft', 3],
  ['cat-pessoal', 'cat-pessoal-soft', 3],
  ['cat-casa', 'cat-casa-soft', 3],

  // marca e foco
  ['ring-full', 'bg', 3],
  ['ring-full', 'surface', 3],
  ['coral', 'bg', 3],
  ['coral', 'surface', 3],
  ['ring-today', 'bg', 3],
  ['focus', 'bg', 3],
  ['focus', 'surface', 3],

  // toast: ele tem fundo próprio e precisa funcionar sozinho
  ['toast-text', 'toast-bg', 4.5],
  ['toast-link', 'toast-bg', 4.5],

  // pílula de dia selecionada: o inverso total (--bg sobre --text)
  ['bg', 'text', 4.5],
];

function run(theme, tokens) {
  const rows = [];
  let failed = 0;

  for (const [fg, bg, min] of PAIRS) {
    const a = tokens[fg];
    const b = tokens[bg];
    if (!a || !b) {
      rows.push({ fg, bg, ratio: null, min, ok: false, why: 'token ausente' });
      failed++;
      continue;
    }
    const ratio = hex(a, b);
    const ok = ratio >= min;
    if (!ok) failed++;
    rows.push({ fg, bg, ratio, min, ok, why: '' });
  }

  console.log(`\n  ${theme}`);
  console.log(`  ${'─'.repeat(58)}`);
  for (const r of rows) {
    const mark = r.ok ? '  ok ' : ' FALHA';
    const value = r.ratio === null ? r.why : `${r.ratio.toFixed(2)}:1`;
    console.log(
      `  ${mark}  ${`${r.fg} / ${r.bg}`.padEnd(34)} ${value.padStart(9)}`
      + `   mín ${r.min}`,
    );
  }
  return failed;
}

const css = await readFile(TOKENS, 'utf8');
const light = parseBlock(css, "[data-theme='light']");
const dark = parseBlock(css, "[data-theme='dark']");

const failures = run('claro', light) + run('escuro', dark);

console.log('');
if (failures > 0) {
  console.error(`  ${failures} par(es) reprovado(s). Troca o tom, não a regra.\n`);
  process.exit(1);
}
console.log(`  ${PAIRS.length * 2} pares verificados, todos passam.\n`);
