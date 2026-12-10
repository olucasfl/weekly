/**
 * Escolher onde a pessoa mora, para os feriados.
 *
 * O QUE MUDOU, E POR QUÊ
 *
 * Antes isto oferecia seis cidades — as únicas que a `date-holidays` tem no país
 * inteiro. Quem mora em Feira de Santana escolhia o estado e pronto.
 *
 * Agora são **3.828 municípios dos 5.570**, de uma tabela derivada da base
 * aberta (ver `api/scripts/gen-holidays.mjs`). Ainda não é o Brasil todo, e a
 * tela continua dizendo isso — na cidade, no momento em que importa, e não num
 * parágrafo genérico que ninguém lê.
 *
 * POR QUE UM CAMPO DE BUSCA E NÃO UM <select>
 *
 * Minas Gerais tem 853 municípios. Num `<select>` isso é uma coluna de 853
 * linhas que o polegar percorre — no iOS vira uma roleta sem busca. Com
 * `<datalist>` a pessoa digita três letras e acha. É o controle nativo do
 * navegador: teclado certo no celular, sem biblioteca, sem armadilha de foco.
 */
import { useId, useMemo } from 'react';
import { useHolidayCities, useHolidayPlaces } from '../../lib/hooks';
import { Field } from '../../components/ui';
import type { HolidayCity } from '../../lib/types';

export type Place = { uf?: string | null; ibge?: number | null };

export function PlacePicker({ value, onChange, autoFocus }: {
  value: Place;
  onChange: (p: Place) => void;
  autoFocus?: boolean;
}) {
  const listaId = useId();
  const { data: places, isLoading } = useHolidayPlaces();
  const { data: cidades, isLoading: carregandoCidades } = useHolidayCities(value.uf);

  const estado = places?.find((p) => p.uf === value.uf);
  const escolhida = cidades?.find((c) => c.id === value.ibge);

  // O texto do campo é o nome da cidade escolhida; sem escolha, vazio. Guardar
  // o que foi digitado em estado separado deixaria os dois fora de sincronia no
  // dia em que a pessoa trocasse de estado com uma cidade já marcada.
  const porNome = useMemo(() => {
    const m = new Map<string, HolidayCity>();
    for (const c of cidades ?? []) m.set(c.nome.toLocaleLowerCase('pt-BR'), c);
    return m;
  }, [cidades]);

  return (
    <div className="place-picker">
      <Field label="Estado">
        {({ id }) => (
          <select
            id={id}
            className="select"
            value={value.uf ?? ''}
            autoFocus={autoFocus}
            disabled={isLoading}
            onChange={(e) => onChange({ uf: e.target.value || null, ibge: null })}
          >
            <option value="">{isLoading ? 'Carregando…' : 'Escolher'}</option>
            {places?.map((p) => (
              <option key={p.uf} value={p.uf}>{p.nome}</option>
            ))}
          </select>
        )}
      </Field>

      {value.uf && (
        <Field label="Cidade" hint="Digite as primeiras letras">
          {({ id }) => (
            <>
              <input
                id={id}
                className="input"
                type="text"
                list={listaId}
                autoComplete="off"
                enterKeyHint="done"
                placeholder={carregandoCidades ? 'Carregando…' : 'Ex.: Uberlândia'}
                disabled={carregandoCidades}
                defaultValue={escolhida?.nome ?? ''}
                key={`${value.uf}:${value.ibge ?? ''}`}
                onChange={(e) => {
                  const achada = porNome.get(e.target.value.trim().toLocaleLowerCase('pt-BR'));
                  // Só confirma quando o texto bate com uma cidade de verdade:
                  // meio nome digitado não pode apagar a escolha anterior a cada
                  // tecla, nem gravar um município que não existe.
                  if (achada) onChange({ uf: value.uf, ibge: achada.id });
                  else if (e.target.value === '') onChange({ uf: value.uf, ibge: null });
                }}
              />
              <datalist id={listaId}>
                {cidades?.map((c) => (
                  <option key={c.id} value={c.nome} />
                ))}
              </datalist>
            </>
          )}
        </Field>
      )}

      {escolhida && !escolhida.temFeriado && (
        <p className="muted place-picker__note">
          <strong>{escolhida.nome}</strong> não está na base de feriados municipais
          — ela cobre 3.828 das 5.570 cidades. Entram os nacionais e os
          de {estado?.nome}. Se a sua cidade tem um feriado próprio, dá para criar
          como evento que repete todo ano.
        </p>
      )}
      {escolhida?.temFeriado && (
        <p className="muted place-picker__note">
          Entram os nacionais, os de {estado?.nome} e os de {escolhida.nome}.
        </p>
      )}
      {estado && !escolhida && (
        <p className="muted place-picker__note">
          Sem cidade, entram os nacionais e os de {estado.nome}.
        </p>
      )}
    </div>
  );
}

/** O rótulo curto do lugar, para a tela dizer o que está valendo hoje. */
export function placeLabel(
  places: { uf: string; nome: string }[] | undefined,
  cidades: { id: number; nome: string }[] | undefined,
  value: Place,
): string | null {
  if (!value.uf) return null;
  const estado = places?.find((p) => p.uf === value.uf)?.nome ?? value.uf;
  const cidade = cidades?.find((c) => c.id === value.ibge)?.nome;
  return cidade ? `${cidade} · ${estado}` : estado;
}
