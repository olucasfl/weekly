/**
 * O ritual do dia (F10): planejar de manhã, encerrar à noite.
 *
 * É o que o Sunsama e o Akiflow fazem de diferente, e o Weekly já tinha as duas
 * peças separadas — nota do dia e progresso do dia. Isto só as junta num momento.
 *
 * Duas decisões que importam:
 *
 * 1. **Não aparece sozinho.** Nada de folha abrindo na cara de quem só queria ver
 *    a quinta-feira. É um botão no dia de hoje, e quem não quiser nunca toca nele.
 *
 * 2. **O que não foi feito é re-oferecido, não cobrado.** Encerrar o dia lista o
 *    pendente com um botão por item: passar para amanhã, ou pulei. Sem contagem
 *    de falhas, sem "você deixou 4 coisas para trás" — um app que faz você se
 *    sentir mal é um app que você para de abrir.
 */
import { useState } from 'react';
import { CalendarPlus, Moon, SkipForward, Sun } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { Button } from '../../components/ui';
import { DayNote } from './DayNote';
import { addDaysISO, formatDayMonth, formatTimeRange } from '../../lib/date';
import type { Occurrence } from '../../lib/types';

export type RitualMode = 'plan' | 'close';

/** Antes das 12h o ritual oferecido é o de planejar; depois, o de encerrar. */
export function ritualModeFor(now: Date): RitualMode {
  return now.getHours() < 12 ? 'plan' : 'close';
}

export function DayRitual({ date, items, mode, onClose, onMoveToTomorrow, onSkip }: {
  date: string;
  items: Occurrence[];
  mode: RitualMode;
  onClose: () => void;
  /** Passa a ocorrência para amanhã: pula hoje e põe um dia extra amanhã. */
  onMoveToTomorrow: (item: Occurrence) => void;
  onSkip: (item: Occurrence) => void;
}) {
  // Some da lista assim que a pessoa resolve — sem esperar o refetch, que num
  // celular lento deixaria o item piscando de volta.
  const [resolved, setResolved] = useState<Set<string>>(new Set());

  const pending = items.filter(
    (i) => !i.done && !i.skipped && !i.readOnly && !resolved.has(`${i.taskId}:${i.date}`),
  );
  const done = items.filter((i) => i.done);

  function resolve(item: Occurrence, run: () => void) {
    setResolved((s) => new Set(s).add(`${item.taskId}:${item.date}`));
    run();
  }

  const title = mode === 'plan' ? 'Planejar o dia' : 'Encerrar o dia';

  return (
    <Sheet open onClose={onClose} title={title}>
      <p className="muted">
        {mode === 'plan'
          ? `${formatDayMonth(date)} — ${items.length === 0
              ? 'nada marcado para hoje.'
              : `${items.length} ${items.length === 1 ? 'coisa' : 'coisas'} no dia.`}`
          : `${formatDayMonth(date)} — ${done.length} de ${items.length} ${done.length === 1 ? 'feita' : 'feitas'}.`}
      </p>

      {mode === 'close' && pending.length > 0 && (
        <>
          <h3 className="section-title">Ficou para depois</h3>
          <p className="muted">
            Nada aqui é cobrança. Escolha o que fazer com cada um — ou feche e
            deixe como está.
          </p>
          <ul className="stack ritual-list">
            {pending.map((item) => (
              <li key={`${item.taskId}-${item.date}`} className="ritual-row">
                <span className="ritual-row__name">{item.title}</span>
                <span className="ritual-row__actions">
                  <Button
                    variant="ghost"
                    icon={<CalendarPlus size={15} />}
                    onClick={() => resolve(item, () => onMoveToTomorrow(item))}
                  >
                    amanhã
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<SkipForward size={15} />}
                    onClick={() => resolve(item, () => onSkip(item))}
                  >
                    pulei
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {mode === 'close' && pending.length === 0 && (
        <p className="ritual-clear">
          <Moon size={18} aria-hidden /> Nada pendente. Bom descanso.
        </p>
      )}

      {mode === 'plan' && items.length === 0 && (
        <p className="ritual-clear">
          <Sun size={18} aria-hidden /> Dia livre. Dá para deixar assim.
        </p>
      )}

      {/*
        Planejar MOSTRA o dia. Antes este modo não listava nada: dizia "dê uma
        olhada no que vem" e trazia só a anotação — a MESMA que já estava na
        tela, logo atrás da folha. Abrir o ritual rendia o mesmo campo duas
        vezes e nenhuma olhada no que vinha.
      */}
      {mode === 'plan' && items.length > 0 && (
        <>
          <h3 className="section-title">O que vem hoje</h3>
          <ul className="stack ritual-list">
            {items.map((item) => {
              const hora = formatTimeRange(item.startTime, item.endTime);
              return (
                <li key={`${item.taskId}-${item.date}`} className="ritual-row">
                  <span className="ritual-row__name">{item.title}</span>
                  {hora && <span className="ritual-row__when">{hora}</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {/*
        A nota só no encerrar. Ela já existe na tela do dia; repeti-la ao
        PLANEJAR punha o mesmo campo vazio duas vezes, um atrás do outro. À
        noite ela não repete nada: a folha cobre a tela e "como foi" é a
        pergunta do momento.
      */}
      {mode === 'close' && (
        <>
          <h3 className="section-title">Como foi</h3>
          <DayNote date={date} />
        </>
      )}

      <p className="muted ritual-foot">
        {mode === 'close' && `Amanhã é ${formatDayMonth(addDaysISO(date, 1))}.`}
      </p>
    </Sheet>
  );
}
