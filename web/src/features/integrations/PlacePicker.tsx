/**
 * Escolher onde a pessoa mora, para os feriados.
 *
 * O limite honesto, medido antes de desenhar: a `date-holidays` tem os 27
 * estados brasileiros, e dados municipais de SEIS cidades no país inteiro —
 * Goiânia, Belo Horizonte, Recife, Curitiba, Rio de Janeiro e São Paulo. Não dá
 * para entregar "todos os feriados da sua cidade" a quem mora em Feira de
 * Santana, e fingir que dá seria pior do que não oferecer: a pessoa marcaria a
 * cidade, veria o calendário sem o aniversário do município e concluiria que o
 * app está quebrado.
 *
 * Então a tela diz o que cobre. O estado entra sempre (26 dos 27 acrescentam
 * feriado de verdade), a cidade entra onde existe, e onde não existe o texto
 * avisa — com a saída à mão, que é criar o feriado como um evento anual.
 */
import { useHolidayPlaces } from '../../lib/hooks';
import { Field } from '../../components/ui';

export type Place = { uf?: string | null; city?: string | null };

export function PlacePicker({ value, onChange, autoFocus }: {
  value: Place;
  onChange: (p: Place) => void;
  autoFocus?: boolean;
}) {
  const { data: places, isLoading } = useHolidayPlaces();

  const estado = places?.find((p) => p.uf === value.uf);
  const cidades = estado?.cidades ?? [];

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
          onChange={(e) => onChange({ uf: e.target.value || null, city: null })}
        >
          <option value="">{isLoading ? 'Carregando…' : 'Escolher'}</option>
          {places?.map((p) => (
            <option key={p.uf} value={p.uf}>{p.nome}</option>
          ))}
        </select>
        )}
      </Field>

      {cidades.length > 0 && (
        <Field label="Cidade">
          {({ id }) => (
          <select
            id={id}
            className="select"
            value={value.city ?? ''}
            onChange={(e) => onChange({ uf: value.uf, city: e.target.value || null })}
          >
            <option value="">Outra cidade do estado</option>
            {cidades.map((c) => (
              <option key={c.codigo} value={c.codigo}>{c.nome}</option>
            ))}
          </select>
          )}
        </Field>
      )}

      {estado && cidades.length === 0 && (
        <p className="muted place-picker__note">
          Entram os feriados nacionais e os de {estado.nome}. Os municipais de cada
          cidade não existem numa lista pública confiável — se a sua tem um,
          crie como evento que repete todo ano.
        </p>
      )}
      {estado && cidades.length > 0 && !value.city && (
        <p className="muted place-picker__note">
          Escolha a capital para incluir os feriados dela também. Para as outras
          cidades do estado, entram os nacionais e os de {estado.nome}.
        </p>
      )}
    </div>
  );
}

/** O rótulo curto de um lugar, para a tela mostrar o que está valendo. */
export function placeLabel(
  places: { uf: string; nome: string; cidades: { codigo: string; nome: string }[] }[] | undefined,
  value: Place,
): string | null {
  if (!value.uf) return null;
  const estado = places?.find((p) => p.uf === value.uf);
  if (!estado) return value.uf;
  const cidade = estado.cidades.find((c) => c.codigo === value.city);
  return cidade ? `${cidade.nome} · ${estado.nome}` : estado.nome;
}
