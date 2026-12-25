/**
 * A Semana — a tela principal.
 *
 * O que mudou nesta rodada:
 *  N1  o estado vive na URL (`/dia/:date`, `/semana/:weekStart`, `/mes/:ym`). Antes
 *      dia, semana e modo de visualização eram `useState` + localStorage, então não
 *      dava para compartilhar link, o botão voltar não fazia sentido, o refresh
 *      perdia onde você estava e a notificação não conseguia abrir o dia certo.
 *  F6   o filtro por categoria, que existia como `filterCatId` morto nas três views.
 *  F11  apagar pergunta o escopo em vez de sempre cortar "de hoje em diante".
 *  M10  atalhos de teclado, desenhados na interface.
 *  §9   no PC, uma coluna por dia + painel do dia ao lado. Não é grade de horas.
 */
import { useEffect, useMemo, useState } from 'react';
import { CategoryPicker } from '../../components/CategoryPicker';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, LayoutGrid, List, Moon, Plus, RotateCcw, Sun } from 'lucide-react';
import { AgendaSwitcher } from '../../components/AgendaSwitcher';
import { AppNav } from '../../components/AppNav';
import { WeekRing } from '../../components/WeekRing';
import { Sheet } from '../../components/Sheet';
import { ScopeDialog, type Scope } from '../../components/ScopeDialog';
import { DayRitual, ritualModeFor, type RitualMode } from './DayRitual';
import {
  Button, Empty, IconButton, Kbd, ListSkeleton, Segmented,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { ItemCard } from '../items/ItemCard';
import { useSwipe } from '../../lib/swipe';
import { ItemForm, draftFromItem, emptyDraft } from '../items/ItemForm';
import { GoalsCard } from '../goals/GoalsCard';
import { DayNote } from './DayNote';
import { MonthView } from './MonthView';
import { TimeGridView } from './TimeGridView';
import {
  useAddExtraDay, useBulkDone, useCategories, useDeleteItem, useItems, useSkip,
  useToggleDone, useToggleStep, useWeek,
} from '../../lib/hooks';
import {
  addDaysISO, addMonths, capitalizeFirst, formatDayLong, formatMonthLong, formatWeekRange,
  isoWeekNumber, orderedDayNames, todayISO, weekDaysISO, weekStartOf,
} from '../../lib/date';
import type { Item, ItemDraft, Occurrence } from '../../lib/types';

type ViewMode = 'list' | 'grid' | 'month';

const VIEW_KEY = 'weekly:view';

export function WeekScreen({ view, openForm }: { view?: ViewMode; openForm?: boolean }) {
  const params = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const today = todayISO();
  // F10: de manhã o ritual oferecido é o de planejar; da tarde em diante, o de
  // encerrar. Calculado uma vez por render, não num estado — a pessoa não fica
  // com a tela aberta das 11h59 às 12h01 esperando o botão mudar.
  const ritualMode = ritualModeFor(new Date());
  const [ritual, setRitual] = useState<RitualMode | null>(null);

  // ─── estado que vem da URL (N1) ───────────────────────────────────────────
  const selectedDate = params.date
    ?? (params.weekStart ? params.weekStart : today);
  const weekStart = weekStartOf(selectedDate);
  const weekDays = weekDaysISO(weekStart);

  const [mode, setMode] = useState<ViewMode>(
    () => view ?? (localStorage.getItem(VIEW_KEY) as ViewMode) ?? 'list',
  );
  useEffect(() => {
    if (view) setMode(view);
  }, [view]);
  useEffect(() => {
    try { localStorage.setItem(VIEW_KEY, mode); } catch { /* modo privado */ }
  }, [mode]);

  const [filterCat, setFilterCat] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string; draft: ItemDraft } | null>(
    () => (openForm ? { draft: emptyDraft(todayISO()) } : null),
  );
  const [scopeFor, setScopeFor] = useState<{ item: Occurrence; action: 'delete' } | null>(null);
  const [addExisting, setAddExisting] = useState(false);

  // ─── dados ────────────────────────────────────────────────────────────────
  const { data: occurrences = [], isLoading } = useWeek(weekStart);
  const { data: categories = [] } = useCategories();
  // Só o que o formulário e o "usar existente" precisam, e só quando precisam —
  // antes a Semana disparava três requests no primeiro paint por causa disto.
  const { data: items = [] } = useItems('all', !!form || addExisting);

  const onError = (m: string) => toast.error(m);
  const toggle = useToggleDone(weekStart, onError);
  const toggleStep = useToggleStep(weekStart, onError);
  const bulk = useBulkDone(weekStart, onError);
  const skip = useSkip(weekStart, onError);
  const del = useDeleteItem(onError);
  const addExtra = useAddExtraDay(onError);

  /**
   * F9: move UMA ocorrência de dia (arrastar no grid).
   *
   * Pula onde estava e põe um dia extra onde caiu — duas chamadas que a API já
   * tem, sem conceito novo no banco. Para um evento pontual isso dá no mesmo que
   * mudar a data, e para uma rotina preserva a regra: "faltei terça, fiz quarta"
   * é um fato daquela semana, não uma mudança de rotina.
   *
   * Sempre com desfazer: um arrasto acidental num celular é fácil demais.
   */
  function moveOccurrence(item: Occurrence, toDate: string) {
    skip.mutate({ taskId: item.taskId, date: item.date, skipped: true });
    addExtra.mutate({ id: item.taskId, date: toDate }, {
      onSuccess: () => {
        toast.undo(`"${item.title}" foi para ${formatDayLong(toDate)}.`, () => {
          skip.mutate({ taskId: item.taskId, date: item.date, skipped: false });
          addExtra.mutate({ id: item.taskId, date: item.date });
        });
      },
    });
  }

  // ─── navegação ────────────────────────────────────────────────────────────
  const goDay = (iso: string) => navigate(`/dia/${iso}`);
  const goWeek = (delta: number) => goDay(addDaysISO(selectedDate, delta * 7));
  const goToday = () => goDay(today);

  // Arrastar a faixa dos dias para o lado troca de semana: ← vai para a próxima,
  // → volta para a anterior. É o mesmo gesto das setas, que só existiam como botão.
  const stripSwipe = useSwipe({ onLeft: () => goWeek(1), onRight: () => goWeek(-1) });

  // ─── recortes ─────────────────────────────────────────────────────────────
  const visible = useMemo(
    () => (filterCat ? occurrences.filter((o) => o.categoryId === filterCat) : occurrences),
    [occurrences, filterCat],
  );

  const dayItems = useMemo(
    () => visible.filter((o) => o.date === selectedDate)
      .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [visible, selectedDate],
  );

  const doneCount = dayItems.filter((o) => o.done).length;

  /** Quantos dias da semana estão 100% — é o que o anel da marca mostra. */
  const ringDone = useMemo(() => weekDays.filter((d) => {
    const items = visible.filter((o) => o.date === d);
    return items.length > 0 && items.every((o) => o.done);
  }).length, [visible, weekDays]);

  const todayIndex = weekDays.indexOf(today);

  // ─── atalhos (M10 / §9.1) ─────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      // Nenhum atalho dispara dentro de campo de texto.
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case 'ArrowLeft':  goWeek(-1); break;
        case 'ArrowRight': goWeek(1); break;
        case 't': case 'T': goToday(); break;
        case 'n': case 'N':
          e.preventDefault();
          setForm({ draft: emptyDraft(selectedDate) });
          break;
        case '1': setMode('list'); break;
        case '2': setMode('grid'); break;
        case '3': setMode('month'); break;
        default: return;
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ─── ações ────────────────────────────────────────────────────────────────
  function openEdit(occ: Occurrence) {
    const item = items.find((i) => i.id === occ.taskId);
    if (!item) {
      // A lista de itens só carrega sob demanda; abrir o formulário a dispara e o
      // efeito abaixo completa o rascunho quando ela chega.
      setForm({ id: occ.taskId, draft: emptyDraft(occ.date) });
      return;
    }
    setForm({ id: item.id, draft: draftFromItem(item) });
  }

  // Completa o rascunho assim que a lista de itens chega (ver `openEdit`).
  useEffect(() => {
    if (!form?.id || form.draft.title) return;
    const item = items.find((i) => i.id === form.id);
    if (item) setForm({ id: item.id, draft: draftFromItem(item) });
  }, [items, form]);

  function duplicate(occ: Occurrence) {
    const item = items.find((i) => i.id === occ.taskId);
    const draft = item ? draftFromItem(item) : emptyDraft(occ.date);
    setForm({ draft: { ...draft, title: `${draft.title} (cópia)` } });
  }

  function onPickScope(scope: Scope) {
    const occ = scopeFor?.item;
    if (!occ) return;
    setScopeFor(null);

    if (scope === 'one') {
      // Apagar o dia faz o cartão SUMIR (no servidor vira `removed`). Antes isto só
      // marcava "pulei", e o cartão continuava na tela com o chip — parecia que
      // apagar não tinha funcionado. O Desfazer traz o dia de volta.
      del.mutate({ id: occ.taskId, scope: 'one', date: occ.date }, {
        onSuccess: () => toast.undo(`“${occ.title}” saiu deste dia.`, () => {
          skip.mutate({ taskId: occ.taskId, date: occ.date, skipped: false });
        }),
      });
      return;
    }

    del.mutate({ id: occ.taskId, scope, date: occ.date }, {
      onSuccess: () => toast.show(
        scope === 'all' ? `“${occ.title}” foi apagada.` : `“${occ.title}” some deste dia em diante.`,
      ),
    });
  }

  const dayNames = orderedDayNames();

  return (
    <>
      <AppNav onCreate={() => setForm({ draft: emptyDraft(selectedDate) })} />

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            {/*
              A sobrancelha dá o contexto; o h1 diz onde você está.
              Na visão de mês isso dizia "DEZEMBRO DE 2026" / "Mês", e logo abaixo
              o navegador do mês repetia "Dezembro de 2026" — o mesmo texto duas
              vezes em 200px, e um h1 que não informava nada.
            */}
            <div className="screen-head__eyebrow">
              {mode === 'month'
                ? (params.ym ?? selectedDate.slice(0, 7)).slice(0, 4)
                : `Semana ${isoWeekNumber(weekStart)} · ${formatWeekRange(weekStart)}`}
            </div>
            <h1 className="screen-head__title">
              {mode === 'month'
                ? capitalizeFirst(formatMonthLong(params.ym ?? selectedDate.slice(0, 7)).split(' de ')[0])
                : capitalizeFirst(formatDayLong(selectedDate).split(',')[0])}
            </h1>
          </div>

          <div className="screen-head__actions">
            <WeekRing
              size={40}
              done={ringDone}
              today={todayIndex === -1 ? null : todayIndex}
              label={`${ringDone} de 7 dias concluídos nesta semana`}
            />
          </div>
        </header>

        <AgendaSwitcher />

        <div className="week-toolbar">
          <Segmented
            ariaLabel="Modo de visualização"
            value={mode}
            onChange={(v) => setMode(v)}
            items={[
              { value: 'list', label: 'Dia' },
              { value: 'grid', label: 'Horários' },
              { value: 'month', label: 'Mês' },
            ]}
          />

          <div className="row" style={{ gap: 2, marginLeft: 'auto' }}>
            {selectedDate !== today && (
              <Button size="sm" variant="ghost" onClick={goToday}>Hoje</Button>
            )}
            {/* No mês estas setas andam de MÊS. Antes andavam de semana e o
                MonthView desenhava o próprio par logo abaixo: dois cabeçalhos
                de mês na mesma tela, cada um fazendo uma coisa diferente. */}
            <IconButton
              label={mode === 'month' ? 'Mês anterior' : 'Semana anterior'}
              onClick={() => (mode === 'month'
                ? navigate(`/mes/${addMonths(params.ym ?? selectedDate.slice(0, 7), -1)}`)
                : goWeek(-1))}
            >
              <ChevronLeft size={20} />
            </IconButton>
            <IconButton
              label={mode === 'month' ? 'Próximo mês' : 'Próxima semana'}
              onClick={() => (mode === 'month'
                ? navigate(`/mes/${addMonths(params.ym ?? selectedDate.slice(0, 7), 1)}`)
                : goWeek(1))}
            >
              <ChevronRight size={20} />
            </IconButton>
          </div>
        </div>

        {/* F6: o filtro por categoria. Virou botão que abre (dez/2026): a faixa
            de pílulas crescia com o número de categorias e empurrava a semana
            para fora da tela. */}
        {categories.length > 0 && mode !== 'month' && (
          <div style={{ marginBottom: 'var(--sp-5)' }}>
            <CategoryPicker
              variant="filter"
              value={filterCat}
              onChange={setFilterCat}
              onError={(m) => toast.error(m)}
            />
          </div>
        )}

        {mode === 'list' && (
          <>
            <div
              className={`day-strip${stripSwipe.swiping ? ' is-swiping' : ''}`}
              style={{
                marginBottom: 'var(--sp-6)',
                ...(stripSwipe.dx ? { transform: `translateX(${stripSwipe.dx * 0.5}px)` } : null),
              }}
              {...stripSwipe.bind}
            >
              {weekDays.map((iso, i) => {
                const count = visible.filter((o) => o.date === iso).length;
                const allDone = count > 0 && visible.filter((o) => o.date === iso).every((o) => o.done);
                return (
                  <button
                    key={iso}
                    type="button"
                    className={[
                      'day-pill',
                      iso === selectedDate ? 'is-selected' : '',
                      iso === today ? 'is-today' : '',
                    ].filter(Boolean).join(' ')}
                    aria-current={iso === selectedDate ? 'date' : undefined}
                    onClick={() => goDay(iso)}
                  >
                    <span className="day-pill__abbr">{dayNames[i]}</span>
                    <span className="day-pill__num">{Number(iso.slice(8, 10))}</span>
                    <span className="day-pill__dots">
                      {count > 0 && !allDone && <span className="day-pill__dot" />}
                      {allDone && <span className="day-pill__dot" style={{ opacity: 1 }} />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="split">
              <div className="split__main stack-lg">
                <section>
                  <div className="section-head">
                    <h2 className="section-head__title">
                      {capitalizeFirst(formatDayLong(selectedDate))}
                      {selectedDate === today && ' · hoje'}
                    </h2>
                    {dayItems.length > 0 && (
                      <div className="row" style={{ gap: 2 }}>
                        <span className="meta dim tnum">
                          {doneCount}/{dayItems.length}
                        </span>
                        <IconButton
                          label="Marcar tudo do dia"
                          disabled={doneCount === dayItems.length || bulk.isPending}
                          onClick={() => bulk.mutate({
                            items: dayItems.filter((o) => !o.done),
                            date: selectedDate,
                            done: true,
                          })}
                        >
                          <CheckCheck size={18} />
                        </IconButton>
                        <IconButton
                          label="Desmarcar tudo do dia"
                          disabled={doneCount === 0 || bulk.isPending}
                          onClick={() => bulk.mutate({
                            items: dayItems.filter((o) => o.done),
                            date: selectedDate,
                            done: false,
                          })}
                        >
                          <RotateCcw size={17} />
                        </IconButton>
                      </div>
                    )}
                  </div>

                  {isLoading && <ListSkeleton rows={4} />}

                  {!isLoading && dayItems.length === 0 && (
                    <Empty
                      ring={<WeekRing size={54} done={0} today={null} />}
                      title={`${capitalizeFirst(formatDayLong(selectedDate).split(',')[0])} está livre`}
                      text={filterCat
                        ? 'Nenhum item desta categoria neste dia.'
                        : 'Nada marcado. Dá para começar agora.'}
                      action={(
                        <Button
                          variant="primary"
                          icon={<Plus size={18} />}
                          onClick={() => setForm({ draft: emptyDraft(selectedDate) })}
                        >
                          Criar
                        </Button>
                      )}
                    />
                  )}

                  {!isLoading && dayItems.length > 0 && (
                    <div className="stack">
                      {dayItems.map((item) => (
                        <ItemCard
                          key={`${item.taskId}-${item.date}`}
                          item={item}
                          onToggle={(done) => toggle.mutate({ taskId: item.taskId, date: item.date, done })}
                          onToggleStep={(stepId, done) => toggleStep.mutate({
                            taskId: item.taskId, stepId, date: item.date, done,
                          })}
                          onEdit={() => openEdit(item)}
                          onDuplicate={() => duplicate(item)}
                          onDelete={() => setScopeFor({ item, action: 'delete' })}
                          onSkip={(skipped) => {
                            skip.mutate({ taskId: item.taskId, date: item.date, skipped });
                            if (skipped) {
                              toast.undo(`"${item.title}": pulei hoje.`, () => {
                                skip.mutate({ taskId: item.taskId, date: item.date, skipped: false });
                              });
                            }
                          }}
                          onSwipeAway={() => {
                            skip.mutate({ taskId: item.taskId, date: item.date, skipped: true });
                            toast.undo(`"${item.title}": pulei hoje.`, () => {
                              skip.mutate({ taskId: item.taskId, date: item.date, skipped: false });
                            });
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {!isLoading && (
                    /*
                      `flexWrap`: no dia de HOJE esta fileira tem três botões, e
                      "Criar" + "Usar algo que já existe" + "Encerrar o dia" somam
                      467px. Num iPhone de 393 isso empurrava a PÁGINA INTEIRA para
                      o lado: dava para arrastar a tela na horizontal, o título
                      saía pela esquerda e os botões respondiam fora do lugar. Nos
                      outros dias são dois botões e o estouro não acontecia — por
                      isso passou despercebido.
                    */
                    <div
                      className="row"
                      style={{ marginTop: 'var(--sp-5)', gap: 'var(--sp-3)', flexWrap: 'wrap' }}
                    >
                      <Button
                        variant="secondary"
                        icon={<Plus size={18} />}
                        onClick={() => setForm({ draft: emptyDraft(selectedDate) })}
                      >
                        Criar
                      </Button>
                      <Button variant="ghost" onClick={() => setAddExisting(true)}>
                        Usar algo que já existe
                      </Button>
                      {/* F10: o ritual só aparece no dia de hoje, e só como
                          botão — nada abre sozinho na cara de quem queria só
                          olhar a quinta-feira. */}
                      {selectedDate === today && (
                        <Button
                          variant="ghost"
                          icon={ritualMode === 'plan' ? <Sun size={17} /> : <Moon size={17} />}
                          onClick={() => setRitual(ritualMode)}
                        >
                          {ritualMode === 'plan' ? 'Planejar o dia' : 'Encerrar o dia'}
                        </Button>
                      )}
                    </div>
                  )}
                </section>

                <DayNote date={selectedDate} />
              </div>

              <aside className="split__aside stack-lg">
                <GoalsCard weekStart={weekStart} />
                <div className="shortcuts">
                  <span className="shortcuts__item"><Kbd>N</Kbd> novo</span>
                  <span className="shortcuts__item"><Kbd>T</Kbd> hoje</span>
                  <span className="shortcuts__item"><Kbd>←</Kbd><Kbd>→</Kbd> semana</span>
                  <span className="shortcuts__item"><Kbd>1</Kbd><Kbd>2</Kbd><Kbd>3</Kbd> visão</span>
                </div>
              </aside>
            </div>
          </>
        )}

        {mode === 'grid' && (
          <TimeGridView
            occurrences={visible}
            weekDays={weekDays}
            today={today}
            selectedDate={selectedDate}
            isLoading={isLoading}
            onSelectDay={goDay}
            onToggle={(taskId, date, done) => toggle.mutate({ taskId, date, done })}
            /* A hora do toque vai junto: tocar no vazio das 14h de quarta e o
               formulário abrir às 00h seria descartar o que o gesto disse. */
            onCreate={(date, hora) => setForm({
              draft: { ...emptyDraft(date), ...(hora ? { startTime: hora } : null) },
            })}
            onMove={(item, toDate) => moveOccurrence(item, toDate)}
          />
        )}

        {mode === 'month' && (
          <MonthView
            month={params.ym ?? selectedDate.slice(0, 7)}
            today={today}
            filterCat={filterCat}
            onOpenDay={(iso) => { setMode('list'); goDay(iso); }}
            onCreate={(iso) => setForm({ draft: emptyDraft(iso) })}
          />
        )}
      </main>

      {form && (
        <ItemForm
          open
          id={form.id}
          initial={form.draft}
          onClose={() => setForm(null)}
          onError={onError}
          onSaved={() => toast.show(form.id ? 'Salvo.' : 'Criado.')}
        />
      )}

      {scopeFor && (
        <ScopeDialog
          open
          action="delete"
          date={scopeFor.item.date}
          title={scopeFor.item.title}
          single={scopeFor.item.type === 'SCHEDULED'}
          onClose={() => setScopeFor(null)}
          onPick={onPickScope}
        />
      )}

      <AddExistingSheet
        open={addExisting}
        items={items}
        date={selectedDate}
        alreadyThere={new Set(dayItems.map((o) => o.taskId))}
        onClose={() => setAddExisting(false)}
        onPick={(item) => {
          addExtra.mutate({ id: item.id, date: selectedDate }, {
            onSuccess: () => {
              toast.show(`“${item.title}” entrou neste dia.`);
              setAddExisting(false);
            },
          });
        }}
      />

      {/* F10: o ritual do dia. "Passar para amanhã" é pular hoje e pôr um dia
          extra amanhã — duas chamadas que a API já tem, sem conceito novo. */}
      {ritual && (
        <DayRitual
          date={selectedDate}
          items={dayItems}
          mode={ritual}
          onClose={() => setRitual(null)}
          onMoveToTomorrow={(item) => {
            const tomorrow = addDaysISO(item.date, 1);
            skip.mutate({ taskId: item.taskId, date: item.date, skipped: true });
            addExtra.mutate({ id: item.taskId, date: tomorrow }, {
              onSuccess: () => toast.show(`"${item.title}" vai para amanhã.`),
            });
          }}
          onSkip={(item) => skip.mutate({ taskId: item.taskId, date: item.date, skipped: true })}
        />
      )}
    </>
  );
}

/** Põe uma rotina ou evento que já existe num dia avulso (`POST /tasks/:id/extra-days`). */
function AddExistingSheet({ open, items, date, alreadyThere, onClose, onPick }: {
  open: boolean;
  items: Item[];
  date: string;
  alreadyThere: Set<string>;
  onClose: () => void;
  onPick: (item: Item) => void;
}) {
  const [q, setQ] = useState('');

  const list = items
    .filter((i) => !alreadyThere.has(i.id) && i.active)
    .filter((i) => i.title.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 40);

  return (
    <Sheet open={open} onClose={onClose} title="Usar algo que já existe">
      <div className="stack">
        <input
          className="input"
          value={q}
          placeholder="Buscar"
          aria-label="Buscar rotina ou evento"
          onChange={(e) => setQ(e.target.value)}
        />
        {list.length === 0 && (
          <p className="field-hint">Nada que já não esteja em {date.slice(8, 10)}/{date.slice(5, 7)}.</p>
        )}
        {list.map((item) => (
          <button key={item.id} type="button" className="pick-row" onClick={() => onPick(item)}>
            <span className="pick-row__title">{item.title}</span>
            <span className="pick-row__meta">
              {item.category?.name ?? (item.type === 'SCHEDULED' ? 'evento' : 'rotina')}
              {' · '}{item.startTime}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
