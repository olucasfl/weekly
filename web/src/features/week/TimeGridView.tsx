/**
 * A semana por horários — uma grade de horas de verdade.
 *
 * O QUE ERA, E POR QUE MUDOU
 *
 * Eram sete colunas empilhadas em `scroll-snap`, cada uma com os cartões em ordem
 * de hora. Na prática virava a aba Dia com rolagem lateral: você via um dia e
 * meio por vez, e para alcançar domingo arrastava seis vezes. O nome "Horários"
 * prometia uma coisa que a tela não entregava — hora aparecia como texto dentro
 * do cartão, igual à lista.
 *
 * Agora a hora é o EIXO. Régua à esquerda, sete colunas, e cada item é um bloco
 * posicionado e dimensionado pelo horário dele. A semana inteira cabe na tela.
 *
 * O QUE SE PERDE, E POR QUE VALE
 *
 * Num celular de 375px cada coluna fica com ~46px, e o título corta. É uma troca
 * consciente: para ler o título inteiro existem a aba Dia e a Agenda. O que só
 * esta tela dá é a FORMA da semana — onde está cheio, onde está livre, que dia
 * começa cedo. Isso uma lista não mostra, por mais que se role.
 *
 * Tocar num bloco marca como feito, igual a todas as outras telas: mudar isso
 * aqui seria uma inconsistência que ninguém pediu. Arrastar para outro dia move
 * **aquela ocorrência**, não a regra (F9) — é o que o gesto parece fazer, e
 * redefinir "toda terça" num arrasto de meio segundo não é escolha de ninguém.
 */
import { useMemo, useRef, useState } from 'react';
import { occurrenceColor } from '../../lib/occurrenceColor';
import { orderedDayNames } from '../../lib/date';
import { tap } from '../../lib/motion';
import type { Occurrence } from '../../lib/types';

/** Abaixo disto é toque, não arrasto: o dedo nunca fica parado de verdade. */
const DRAG_START = 10;

/** Altura de uma hora. Catorze horas × 46px cabem numa rolagem vertical curta. */
const HORA_PX = 46;

/** Uma faixa fina continua clicável; sem isto, um item de 15min some. */
const BLOCO_MIN = 24;

function minutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Item sem hora: meia-noite e sem fim. É assim que feriado e data solta chegam. */
function semHora(o: Occurrence): boolean {
  return (!o.startTime || o.startTime === '00:00') && !o.endTime;
}

/**
 * Reparte em faixas o que acontece ao mesmo tempo.
 *
 * Sem isto, duas aulas das 8h às 10h ficam uma EM CIMA da outra e a de baixo
 * desaparece — o pior defeito possível numa tela cuja promessa é mostrar o que
 * existe.
 *
 * A divisão é por GRUPO que se toca, não pelo dia inteiro. A primeira versão
 * dividia tudo pelo maior número de faixas do dia: um único choque às 8h
 * deixava o item solto das 20h com um terço da largura, sem nada ao lado dele.
 * Agora um bloco só encolhe se tiver mesmo companhia naquele intervalo.
 */
function emFaixas(itens: Occurrence[]): { o: Occurrence; faixa: number; de: number }[] {
  const saida: { o: Occurrence; faixa: number; de: number }[] = [];
  let grupo: { o: Occurrence; faixa: number; de: number }[] = [];
  let fimDoGrupo = -1;
  let fimDaFaixa: number[] = [];

  const fecha = () => {
    const total = Math.max(1, fimDaFaixa.length);
    for (const g of grupo) saida.push({ ...g, de: total });
    grupo = [];
    fimDaFaixa = [];
  };

  for (const o of itens) {
    const ini = minutos(o.startTime);
    // Item sem fim ocupa uma hora, e nada ocupa menos de 30min: um compromisso
    // de 5 minutos não deve roubar meia coluna de quem está ao lado.
    const fim = Math.max(ini + 30, o.endTime ? minutos(o.endTime) : ini + 60);

    if (ini >= fimDoGrupo && grupo.length > 0) fecha();

    let faixa = fimDaFaixa.findIndex((f) => f <= ini);
    if (faixa === -1) { faixa = fimDaFaixa.length; fimDaFaixa.push(fim); }
    else fimDaFaixa[faixa] = fim;

    grupo.push({ o, faixa, de: 1 });
    fimDoGrupo = Math.max(fimDoGrupo, fim);
  }
  if (grupo.length > 0) fecha();

  return saida;
}
/**
 * Onde um bloco fica dentro da coluna, quando divide espaço com outros.
 *
 * Dividir a largura em partes iguais funciona até três: numa coluna de 42px
 * isso dá tiras de 12px, que não se leem nem se tocam. A partir daí os blocos
 * CASCATEIAM — mantêm uma largura mínima e se sobrepõem um pouco, como cartas
 * numa mão. Vê-se quantos são pela borda de cada um, e o último fica inteiro.
 *
 * A alternativa seria empilhar na vertical, dividindo a faixa de horário. Foi
 * recusada: deslocaria o bloco do minuto em que ele começa, e o eixo do tempo
 * é a única coisa que esta tela tem que a lista não tem.
 */
const LARGURA_MIN = 46; // % da coluna

function posicao(faixa: number, de: number) {
  const largura = Math.max(100 / de, LARGURA_MIN);
  const passo = de > 1 ? (100 - largura) / (de - 1) : 0;
  return {
    left: `calc(${faixa * passo}% + 1px)`,
    width: `calc(${largura}% - 2px)`,
    // O de cima é o último: sem isto a ordem de pilha seria a do DOM e o
    // primeiro bloco ficaria coberto sem nada visível dele.
    zIndex: faixa + 1,
  };
}

export function TimeGridView({
  occurrences, weekDays, today, selectedDate, isLoading, onSelectDay, onToggle,
  onMove, onCreate,
}: {
  occurrences: Occurrence[];
  weekDays: string[];
  today: string;
  selectedDate: string;
  isLoading: boolean;
  onSelectDay: (iso: string) => void;
  onToggle: (taskId: string, date: string, done: boolean) => void;
  /** F9: soltou o cartão noutro dia. Move só aquela ocorrência. */
  onMove?: (item: Occurrence, toDate: string) => void;
  /** F9: tocou no vazio de uma coluna. A hora vem junto: criar às 14h na coluna
      de quarta é o que o toque ali significa. */
  onCreate?: (date: string, hora?: string) => void;
}) {
  const dayNames = orderedDayNames();
  const [dragging, setDragging] = useState<Occurrence | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);

  const comHora = occurrences.filter((o) => !semHora(o));

  /*
   * A régua cobre só o que a semana usa. Fixar 0h–24h daria 24 faixas para uma
   * semana que acontece entre 7h e 20h — rolagem vertical por nada. O piso de
   * seis horas evita o oposto: uma semana com um único item às 15h não pode
   * virar uma régua de uma linha só, que não parece régua nenhuma.
   */
  const { h0, h1 } = useMemo(() => {
    if (comHora.length === 0) return { h0: 7, h1: 20 };
    let min = 24;
    let max = 0;
    for (const o of comHora) {
      min = Math.min(min, Math.floor(minutos(o.startTime) / 60));
      max = Math.max(max, Math.ceil(minutos(o.endTime || o.startTime) / 60) + (o.endTime ? 0 : 1));
    }
    min = Math.max(0, min);
    max = Math.min(24, Math.max(max, min + 6));
    return { h0: min, h1: max };
  }, [comHora]);

  const horas = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
  const alturaPx = (h1 - h0) * HORA_PX;

  const agora = new Date();
  const minutoDeAgora = agora.getHours() * 60 + agora.getMinutes();
  const mostraAgora = weekDays.includes(today)
    && minutoDeAgora >= h0 * 60 && minutoDeAgora <= h1 * 60;

  function dayUnder(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y);
    return el?.closest<HTMLElement>('[data-day]')?.dataset.day ?? null;
  }

  function onPointerDown(e: React.PointerEvent, item: Occurrence) {
    if (!onMove || item.readOnly) return;
    start.current = { x: e.clientX, y: e.clientY };
    moved.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent, item: Occurrence) {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    if (!moved.current && Math.hypot(dx, dy) < DRAG_START) return;
    if (!moved.current) { moved.current = true; setDragging(item); }
    setOverDay(dayUnder(e.clientX, e.clientY));
  }

  function onPointerUp(e: React.PointerEvent, item: Occurrence) {
    const wasDrag = moved.current;
    const target = wasDrag ? dayUnder(e.clientX, e.clientY) : null;
    start.current = null;
    moved.current = false;
    setDragging(null);
    setOverDay(null);
    if (!wasDrag) { tap(); onToggle(item.taskId, item.date, !item.done); return; }
    if (target && target !== item.date) { tap(); onMove?.(item, target); }
  }

  /** Onde o dedo tocou vira hora: o vazio das 14h cria às 14h, não às 00h. */
  function horaDoToque(e: React.MouseEvent<HTMLElement>): string {
    const caixa = e.currentTarget.getBoundingClientRect();
    const h = h0 + Math.floor((e.clientY - caixa.top) / HORA_PX);
    return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:00`;
  }

  if (isLoading) {
    return <div className="tgrid tgrid--loading" aria-busy="true" />;
  }

  return (
    <div className="tgrid">
      {/* ── cabeçalho: os sete dias, fixos enquanto a grade rola ── */}
      <div className="tgrid__head">
        <span className="tgrid__corner" aria-hidden />
        {weekDays.map((iso, i) => (
          <button
            key={iso}
            type="button"
            className={[
              'tgrid__day',
              iso === today ? 'is-today' : '',
              iso === selectedDate ? 'is-selected' : '',
            ].filter(Boolean).join(' ')}
            onClick={() => { tap(); onSelectDay(iso); }}
          >
            <span className="tgrid__abbr">{dayNames[i]}</span>
            <span className="tgrid__num tnum">{Number(iso.slice(8, 10))}</span>
          </button>
        ))}
      </div>

      {/*
        A faixa do dia inteiro. Feriado e aniversário chegam como 00:00 sem fim —
        colocá-los na régua os empilharia todos na meia-noite, longe do olho, e a
        pessoa concluiria que sumiram.
      */}
      {occurrences.some(semHora) && (
        <div className="tgrid__allday">
          <span className="tgrid__rail-label">dia</span>
          {weekDays.map((iso) => (
            <div key={iso} className="tgrid__allday-col" data-day={iso}>
              {occurrences.filter((o) => o.date === iso && semHora(o)).map((o) => (
                <span
                  key={`${o.taskId}-${o.date}`}
                  className="tgrid__pin"
                  style={occurrenceColor(o) ? { background: occurrenceColor(o)! } : undefined}
                  title={o.title}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* ── a grade ── */}
      <div className="tgrid__body" style={{ height: alturaPx }}>
        <div className="tgrid__rail">
          {horas.map((h) => (
            <span key={h} className="tgrid__hour tnum" style={{ top: (h - h0) * HORA_PX }}>
              {h}h
            </span>
          ))}
        </div>

        {weekDays.map((iso) => {
          const doDia = occurrences
            .filter((o) => o.date === iso && !semHora(o))
            .sort((a, b) => a.startTime.localeCompare(b.startTime));

          return (
            <div
              key={iso}
              data-day={iso}
              className={[
                'tgrid__col',
                iso === today ? 'is-today' : '',
                dragging && overDay === iso && overDay !== dragging.date ? 'is-drop' : '',
              ].filter(Boolean).join(' ')}
              onClick={(e) => {
                // Só o vazio cria: um clique que subiu de um bloco já foi tratado.
                if (e.target !== e.currentTarget || !onCreate) return;
                tap();
                onCreate(iso, horaDoToque(e));
              }}
            >
              {horas.map((h) => (
                <span key={h} className="tgrid__line" style={{ top: (h - h0) * HORA_PX }} aria-hidden />
              ))}

              {emFaixas(doDia).map(({ o, faixa, de }) => {
                const ini = minutos(o.startTime);
                const fim = o.endTime ? minutos(o.endTime) : ini + 60;
                const top = ((ini - h0 * 60) / 60) * HORA_PX;
                const alt = Math.max(BLOCO_MIN, ((fim - ini) / 60) * HORA_PX - 2);
                const cor = occurrenceColor(o);

                return (
                  <button
                    key={`${o.taskId}-${o.date}`}
                    type="button"
                    className={[
                      'tgrid__block',
                      o.done ? 'is-done' : '',
                      o.skipped && !o.done ? 'is-skipped' : '',
                      o.readOnly ? 'is-locked' : '',
                      dragging?.taskId === o.taskId && dragging?.date === o.date ? 'is-dragging' : '',
                    ].filter(Boolean).join(' ')}
                    style={{
                      top,
                      height: alt,
                      ...posicao(faixa, de),
                      ...(cor ? { borderLeftColor: cor, background: `color-mix(in srgb, ${cor} 16%, var(--surface-2))` } : null),
                    }}
                    aria-pressed={o.done}
                    aria-label={`${o.title}, ${o.startTime}`}
                    title={`${o.startTime} ${o.title}`}
                    onPointerDown={(e) => onPointerDown(e, o)}
                    onPointerMove={(e) => onPointerMove(e, o)}
                    onPointerUp={(e) => onPointerUp(e, o)}
                    onClick={onMove ? undefined : () => { tap(); onToggle(o.taskId, o.date, !o.done); }}
                  >
                    <span className="tgrid__block-title">{o.title}</span>
                  </button>
                );
              })}

              {iso === today && mostraAgora && (
                <span
                  className="tgrid__now"
                  style={{ top: ((minutoDeAgora - h0 * 60) / 60) * HORA_PX }}
                  aria-hidden
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
