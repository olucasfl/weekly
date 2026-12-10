/**
 * Os feriados que a pessoa acrescenta à mão.
 *
 * Existem porque 8 de dezembro é feriado em muitas cidades brasileiras e em
 * nenhuma base pública. A `date-holidays` cobre os 27 estados e seis capitais;
 * para os outros 5.564 municípios não há lista confiável, e inventar uma seria
 * pior do que não ter — erraria calado.
 *
 * Então a saída é a pessoa dizer. Uma linha por feriado, dia e mês apenas:
 * feriado municipal repete todo ano, e guardar o ano faria sumir no seguinte.
 */
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui';

export type CustomHoliday = { date: string; name: string };

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** `12-08` → `8 de dezembro`. */
export function formatMonthDay(mmdd: string): string {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd);
  if (!m) return mmdd;
  return `${Number(m[2])} de ${MESES[Number(m[1]) - 1] ?? '?'}`;
}

/** Quantos dias tem o mês, usando um ano bissexto para não barrar 29/02. */
function diasDoMes(mes: number): number {
  return new Date(Date.UTC(2028, mes, 0)).getUTCDate();
}

export function CustomHolidays({ value, onChange, busy }: {
  value: CustomHoliday[];
  onChange: (lista: CustomHoliday[]) => void;
  busy?: boolean;
}) {
  const [nome, setNome] = useState('');
  const [mes, setMes] = useState('12');
  const [dia, setDia] = useState('8');

  const date = `${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
  const repetido = value.some((h) => h.date === date);
  const podeAdicionar = nome.trim().length > 0 && !repetido && !busy;

  function adicionar() {
    if (!podeAdicionar) return;
    onChange([...value, { date, name: nome.trim() }]
      .sort((a, b) => a.date.localeCompare(b.date)));
    setNome('');
  }

  return (
    <div className="custom-hol">
      {value.length > 0 && (
        <ul className="custom-hol__list">
          {value.map((h) => (
            <li key={h.date} className="custom-hol__row">
              <span className="custom-hol__when">{formatMonthDay(h.date)}</span>
              <span className="custom-hol__name">{h.name}</span>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 size={15} />}
                aria-label={`Remover ${h.name}`}
                disabled={busy}
                onClick={() => onChange(value.filter((x) => x.date !== h.date))}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="custom-hol__add">
        <input
          className="input custom-hol__input"
          placeholder="Ex.: Padroeira da cidade"
          value={nome}
          maxLength={60}
          disabled={busy}
          onChange={(e) => setNome(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(); } }}
        />
        <div className="custom-hol__date">
          <select
            className="select"
            aria-label="Dia"
            value={dia}
            disabled={busy}
            onChange={(e) => setDia(e.target.value)}
          >
            {Array.from({ length: diasDoMes(Number(mes)) }, (_, i) => String(i + 1)).map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Mês"
            value={mes}
            disabled={busy}
            onChange={(e) => setMes(e.target.value)}
          >
            {MESES.map((nomeMes, i) => (
              <option key={nomeMes} value={String(i + 1).padStart(2, '0')}>{nomeMes}</option>
            ))}
          </select>
          <Button
            variant="secondary"
            icon={<Plus size={16} />}
            disabled={!podeAdicionar}
            onClick={adicionar}
          >
            Juntar
          </Button>
        </div>
      </div>

      <p className="field-hint">
        {repetido
          ? `Já existe um feriado em ${formatMonthDay(date)}. Remova o antigo para trocar.`
          : 'Repete todo ano, na mesma data. Entra na categoria Feriado, sem lembrete e fora do progresso.'}
      </p>
    </div>
  );
}
