/**
 * Gera a tabela de feriados MUNICIPAIS e a lista de municípios.
 *
 *   node scripts/gen-holidays.mjs
 *
 * Saída, em `src/modules/integrations/data/`:
 *   municipal.data.ts    { '<ibge>': ['MM-DD|Nome', …] }
 *   municipios.data.ts   [{ id, nome, uf }] — os 5.571, para a tela de escolha
 *
 * POR QUE UMA TABELA DERIVADA, E NÃO UMA API
 *
 * Não existe API gratuita, sem chave, que cubra o interior: a única que cobre os
 * 5.571 municípios deixa o interior nos planos pagos. Mas feriado municipal é
 * data FIXA — aniversário da cidade, padroeiro —, e isso foi medido, não suposto:
 * comparando 2024, 2025 e 2026 da base aberta, 3.308 dos 3.826 municípios (86%)
 * têm exatamente as mesmas datas nos três anos, e só 3 divergem por completo. As
 * demais diferenças são a base ficando mais completa, não datas mudando de lugar.
 *
 * Então a união dos três anos, guardada como `MM-DD`, vale para QUALQUER ano. Sem
 * chave, sem chamada de rede em produção, e os feriados seguem offline como o
 * resto da integração.
 *
 * O QUE ISTO NÃO É
 *
 * Não é fonte oficial. O repositório de origem compila "diversas fontes
 * públicas", não o Diário Oficial de cada câmara, e cobre 69% dos municípios.
 * A tela diz as duas coisas — ver `PlacePicker`.
 *
 * Gerado como `.ts` e não `.json` de propósito: `tsc` não copia JSON para o
 * `dist/`, e um `readFile` com caminho relativo quebraria em produção de um jeito
 * que só apareceria depois do deploy.
 */
import Holidays from 'date-holidays';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'src', 'modules', 'integrations', 'data');

const ANOS = [2024, 2025, 2026];
const BASE = 'https://raw.githubusercontent.com/joaopbini/feriados-brasil/master/dados/feriados/municipal/json';
const IBGE = 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome';

async function baixar(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} em ${url}`);
  return r.json();
}

/** `Feriado Municipal` é o nome genérico da base; um nome de verdade ganha dele. */
function melhorNome(atual, novo) {
  if (!atual) return novo;
  const generico = (s) => /^feriado municipal$/i.test(s.trim());
  if (generico(atual) && !generico(novo)) return novo;
  return atual;
}

/**
 * As datas MÓVEIS de um ano — as que dependem da Páscoa.
 *
 * Esta é a armadilha da união de anos, e ela quase passou: a base guarda
 * Sexta-feira Santa e Corpus Christi como feriado municipal, com a data daquele
 * ano. Unindo 2024, 2025 e 2026, São Paulo ficaria com Sexta-feira Santa em
 * 29/03 E em 03/04, todo ano, as duas erradas — um feriado fantasma em dois
 * dias quaisquer, sem nada na tela denunciando.
 *
 * Tiradas POR DATA e não por nome: a base escreve o mesmo dia de vários jeitos
 * ("Sexta-feira da Paixão", "Sexta-feira Santa", e até "Aniversário da Ciadade"
 * com a data da Paixão). A data não mente.
 *
 * Nada se perde: Carnaval, Paixão e Corpus Christi já vêm da `date-holidays`
 * como nacionais ou facultativos, calculados para o ano certo.
 */
/**
 * Segunda rede, por nome.
 *
 * O filtro por data deixou passar dois: "Corpus-Christi" e "Corpus Crhisti",
 * em 19/06 — Corpus Christi de 2025, que a `date-holidays` não devolve para
 * todo estado. Fixados, estariam errados em todo ano que não 2025.
 *
 * Por nome é rede frouxa (a base escreve errado), por isso ela vem DEPOIS da
 * rede por data, não no lugar dela. Nada se perde: estes dias já vêm da
 * biblioteca, calculados a partir da Páscoa do ano certo.
 */
const MOVEL_POR_NOME =
  /carnaval|corpus\s*-?\s*c[rh]|sexta-?feira\s+(santa|da\s+paix)|paix[ãa]o|cinzas|p[áa]scoa/i;

function moveis(ano) {
  const hd = new Holidays('BR');
  return new Set((hd.getHolidays(ano) ?? []).map((h) => h.date.slice(0, 10)));
}

const municipal = new Map();

for (const ano of ANOS) {
  const linhas = await baixar(`${BASE}/${ano}.json`);
  const nacionais = moveis(ano);
  let descartadas = 0;
  for (const l of linhas) {
    const m = /^(\d{2})\/(\d{2})\/\d{4}$/.exec(String(l.data ?? ''));
    if (!m) continue;
    const mmdd = `${m[2]}-${m[1]}`;
    if (nacionais.has(ano + "-" + m[2] + "-" + m[1])) { descartadas++; continue; }
    if (MOVEL_POR_NOME.test(String(l.nome ?? ""))) { descartadas++; continue; }
    // 29 de fevereiro num ano comum não existe; guardá-lo criaria um feriado que
    // só aparece de quatro em quatro anos e some sem explicação nos outros três.
    if (mmdd === '02-29') continue;
    const id = String(l.codigo_ibge);
    if (!municipal.has(id)) municipal.set(id, new Map());
    const datas = municipal.get(id);
    datas.set(mmdd, melhorNome(datas.get(mmdd), String(l.nome ?? 'Feriado municipal')));
  }
  console.log(ano + ": " + linhas.length + " linhas, " + descartadas + " caíram em data nacional ou móvel");
}

const ibge = await baixar(IBGE);
const municipios = ibge
  .map((m) => ({ id: m.id, nome: m.nome, uf: m.microrregiao?.mesorregiao?.UF?.sigla ?? '' }))
  .filter((m) => m.uf)
  .sort((a, b) => a.uf.localeCompare(b.uf) || a.nome.localeCompare(b.nome, 'pt-BR'));

const conhecidos = new Set(municipios.map((m) => String(m.id)));
const orfaos = [...municipal.keys()].filter((k) => !conhecidos.has(k));
if (orfaos.length) {
  // Um código que o IBGE não conhece viraria feriado de uma cidade que a tela
  // não sabe mostrar. Melhor saber agora do que descobrir em produção.
  console.warn(`AVISO: ${orfaos.length} códigos fora da lista do IBGE, descartados`);
  for (const k of orfaos) municipal.delete(k);
}

const tabela = Object.fromEntries(
  [...municipal.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, datas]) => [
      id,
      [...datas.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => `${d}|${n}`),
    ]),
);

await mkdir(OUT, { recursive: true });

const aviso = `/* GERADO por scripts/gen-holidays.mjs — não edite à mão. */\n`;

await writeFile(path.join(OUT, 'municipal.data.ts'),
  `${aviso}export const MUNICIPAL: Record<string, string[]> = ${JSON.stringify(tabela)};\n`);

await writeFile(path.join(OUT, 'municipios.data.ts'),
  `${aviso}export type Municipio = { id: number; nome: string; uf: string };\n`
  + `export const MUNICIPIOS: Municipio[] = ${JSON.stringify(municipios)};\n`);

const datas = [...municipal.values()].reduce((n, d) => n + d.size, 0);
console.log(`municípios com feriado: ${municipal.size} de ${municipios.length}`);
console.log(`datas: ${datas}`);
