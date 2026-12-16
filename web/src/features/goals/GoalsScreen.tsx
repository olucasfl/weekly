/**
 * Metas (N6).
 *
 * A aba existia no menu e caía numa tela que **não existia** — `/metas` dava tela
 * branca. O card da Semana era o único lugar com metas, e lá não dava para criar,
 * editar nem apagar. Aqui dá.
 *
 * Meta tem dois tipos: *recorrente* (`weekStart: null`, vale toda semana) e *desta
 * semana* (`weekStart` preenchido). A diferença some no card, por isso aparece aqui
 * como duas seções com nome.
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { AppNav } from '../../components/AppNav';
import { Sheet } from '../../components/Sheet';
import {
  Button, Chip, Empty, Field, IconButton, Input, ListSkeleton, Meter, SwitchRow,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import {
  useAgendas, useCategories, useDeleteGoal, useGoalProgress, useGoals, useSaveGoal,
} from '../../lib/hooks';
import { addDaysISO, formatWeekRange, isoWeekNumber, todayISO, weekStartOf } from '../../lib/date';
import type { Goal } from '../../lib/types';
import { AgendaSwitcher } from '../../components/AgendaSwitcher';
import { currentAgenda } from '../../store/agendaFilter';

type Draft = {
  title: string;
  target: number;
  recurring: boolean;
  categoryId: string | null;
  /** Onde a meta mora (só na criação): `null` = Pessoal. */
  agendaId: string | null;
};

/** Meta nova nasce na agenda que o filtro do topo mostra (Todas e Pessoal → Pessoal). */
function newAgenda(): string | null {
  const a = currentAgenda();
  return a === 'all' || a === 'personal' ? null : a;
}

export function GoalsScreen() {
  const toast = useToast();
  const [weekStart, setWeekStart] = useState(() => weekStartOf(todayISO()));
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);
  const [confirmDel, setConfirmDel] = useState<Goal | null>(null);

  const { data: goals = [], isLoading } = useGoals(weekStart);
  const { data: categories = [] } = useCategories();
  const { data: agendas = [] } = useAgendas();
  const podeCriarEm = agendas.filter((a) => a.role !== 'VIEW');
  const onError = (m: string) => toast.error(m);
  const save = useSaveGoal(weekStart, onError);
  const del = useDeleteGoal(weekStart, onError);
  const progress = useGoalProgress(weekStart, onError);

  const recurring = goals.filter((g) => g.weekStart === null);
  const thisWeek = goals.filter((g) => g.weekStart !== null);
  const doneCount = goals.filter((g) => g.done).length;
  const isCurrent = weekStart === weekStartOf(todayISO());

  function submit() {
    if (!editing) return;
    const title = editing.draft.title.trim();
    if (!title) { onError('Dá um nome para a meta.'); return; }
    if (editing.draft.target < 1) { onError('O alvo tem de ser pelo menos 1.'); return; }

    save.mutate({
      id: editing.id,
      title,
      target: editing.draft.target,
      // `null` é "toda semana"; preenchido é "só nesta". É assim que a API distingue.
      weekStart: editing.draft.recurring ? null : weekStart,
      categoryId: editing.draft.agendaId ? null : editing.draft.categoryId,
      // Só na criação; a agenda de uma meta não muda depois.
      ...(editing.id ? {} : { agendaId: editing.draft.agendaId }),
    }, {
      onSuccess: () => {
        toast.show(editing.id ? 'Meta salva.' : 'Meta criada.');
        setEditing(null);
      },
    });
  }

  return (
    <>
      <AppNav onCreate={() => setEditing({
        draft: { title: '', target: 3, recurring: true, categoryId: null, agendaId: newAgenda() },
      })} />

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">
              Semana {isoWeekNumber(weekStart)} · {formatWeekRange(weekStart)}
            </div>
            <h1 className="screen-head__title">Metas</h1>
          </div>
          <div className="screen-head__actions">
            {!isCurrent && (
              <Button size="sm" variant="ghost"
                      onClick={() => setWeekStart(weekStartOf(todayISO()))}>
                Esta semana
              </Button>
            )}
            <IconButton label="Semana anterior"
                        onClick={() => setWeekStart(addDaysISO(weekStart, -7))}>
              <ChevronLeft size={20} />
            </IconButton>
            <IconButton label="Próxima semana"
                        onClick={() => setWeekStart(addDaysISO(weekStart, 7))}>
              <ChevronRight size={20} />
            </IconButton>
          </div>
        </header>

        <AgendaSwitcher />

        {isLoading && <ListSkeleton rows={3} />}

        {goals.length > 0 && (
          <section className="goal-summary" aria-label="Resumo da semana">
            <div className="goal-summary__text">
              <span className="goal-summary__value tnum">{doneCount}<span className="dim">/{goals.length}</span></span>
              <span className="goal-summary__label">
                {doneCount === goals.length ? 'metas batidas. Semana feita!' : doneCount === 1 ? 'meta batida' : 'metas batidas'}
              </span>
            </div>
            <Meter value={doneCount} max={goals.length} label={`${doneCount} de ${goals.length} metas batidas`} />
          </section>
        )}

        {!isLoading && goals.length === 0 && (
          <Empty
            ring={<Target size={44} strokeWidth={1.2} />}
            title="Nenhuma meta ainda"
            text="Meta é um contador semanal: “academia 3x”, “ler 4 vezes”. Conta junto com o que você risca na Semana."
            action={(
              <Button variant="primary" icon={<Plus size={18} />}
                      onClick={() => setEditing({
                        draft: { title: '', target: 3, recurring: true, categoryId: null, agendaId: newAgenda() },
                      })}>
                Criar meta
              </Button>
            )}
          />
        )}

        {agendas.length === 0 ? (
          <>
        {recurring.length > 0 && (
          <GoalSection
            title="Toda semana"
            hint="Reaparecem zeradas a cada semana."
            goals={recurring}
            onBump={(g, d) => progress.mutate({ id: g.id, count: Math.max(0, g.count + d) })}
            onEdit={(g) => setEditing({
              id: g.id,
              draft: { title: g.title, target: g.target, recurring: true, categoryId: g.categoryId, agendaId: g.agenda?.id ?? null },
            })}
            onDelete={setConfirmDel}
          />
        )}

        {thisWeek.length > 0 && (
          <GoalSection
            title="Só nesta semana"
            goals={thisWeek}
            onBump={(g, d) => progress.mutate({ id: g.id, count: Math.max(0, g.count + d) })}
            onEdit={(g) => setEditing({
              id: g.id,
              draft: { title: g.title, target: g.target, recurring: false, categoryId: g.categoryId, agendaId: g.agenda?.id ?? null },
            })}
            onDelete={setConfirmDel}
          />
        )}
          </>
        ) : (
          // Com agendas compartilhadas, as metas se agrupam por agenda: a Pessoal primeiro.
          [{ id: null as string | null, name: 'Pessoal', color: null as string | null }, ...agendas]
            .map((ag) => ({ ag, lista: goals.filter((g) => (g.agenda?.id ?? null) === ag.id) }))
            .filter((x) => x.lista.length > 0)
            .map(({ ag, lista }) => (
              <GoalSection
                key={ag.id ?? 'personal'}
                title={ag.name}
                dot={ag.color ?? undefined}
                goals={lista}
                onBump={(g, d) => progress.mutate({ id: g.id, count: Math.max(0, g.count + d) })}
                onEdit={(g) => setEditing({
                  id: g.id,
                  draft: { title: g.title, target: g.target, recurring: g.weekStart === null, categoryId: g.categoryId, agendaId: g.agenda?.id ?? null },
                })}
                onDelete={setConfirmDel}
              />
            ))
        )}
      </main>

      {editing && (
        <Sheet
          open
          onClose={() => setEditing(null)}
          title={editing.id ? 'Editar meta' : 'Nova meta'}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
              <Button variant="primary" className="grow" loading={save.isPending} onClick={submit}>
                {editing.id ? 'Salvar' : 'Criar'}
              </Button>
            </>
          )}
        >
          <div className="stack-lg">
            <Field label="Meta">
              {({ id }) => (
                <Input id={id} autoFocus value={editing.draft.title} placeholder="Academia"
                       onChange={(e) => setEditing({
                         ...editing, draft: { ...editing.draft, title: e.target.value },
                       })} />
              )}
            </Field>

            <Field label="Quantas vezes por semana">
              {({ id }) => (
                <Input id={id} type="number" min={1} max={99} value={editing.draft.target}
                       onChange={(e) => setEditing({
                         ...editing, draft: { ...editing.draft, target: Number(e.target.value) },
                       })} />
              )}
            </Field>

            {!editing.id && podeCriarEm.length > 0 && (
              <div className="col" style={{ gap: 'var(--sp-3)' }}>
                <span className="form-label">Em qual agenda</span>
                <div className="filter-row">
                  <Chip on={editing.draft.agendaId === null}
                        onClick={() => setEditing({ ...editing, draft: { ...editing.draft, agendaId: null } })}>
                    Pessoal
                  </Chip>
                  {podeCriarEm.map((ag) => (
                    <Chip key={ag.id} dot={ag.color} on={editing.draft.agendaId === ag.id}
                          onClick={() => setEditing({ ...editing, draft: { ...editing.draft, agendaId: ag.id, categoryId: null } })}>
                      {ag.name}
                    </Chip>
                  ))}
                </div>
                {editing.draft.agendaId && (
                  <span className="field-hint">Meta compartilhada: o contador é um só e todos veem. Conta à mão, sem categoria.</span>
                )}
              </div>
            )}

            {!editing.draft.agendaId && <div className="col" style={{ gap: 'var(--sp-3)' }}>
              <span className="form-label">Categoria</span>
              <span className="field-hint">
                Com categoria, riscar um item dela na Semana conta +1 aqui sozinho.
              </span>
              <div className="filter-row">
                <Chip on={editing.draft.categoryId === null}
                      onClick={() => setEditing({
                        ...editing, draft: { ...editing.draft, categoryId: null },
                      })}>
                  Nenhuma
                </Chip>
                {categories.map((c) => (
                  <Chip key={c.id} dot={c.color} on={editing.draft.categoryId === c.id}
                        onClick={() => setEditing({
                          ...editing, draft: { ...editing.draft, categoryId: c.id },
                        })}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>}

            <SwitchRow
              label="Toda semana"
              hint="Desligada, a meta vale só na semana que está aberta."
              on={editing.draft.recurring}
              onChange={(v) => setEditing({
                ...editing, draft: { ...editing.draft, recurring: v },
              })}
            />
          </div>
        </Sheet>
      )}

      {confirmDel && (
        <Sheet
          open
          onClose={() => setConfirmDel(null)}
          title={`Apagar “${confirmDel.title}”?`}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setConfirmDel(null)}>Cancelar</Button>
              <Button variant="danger" className="grow" loading={del.isPending}
                      onClick={() => del.mutate(confirmDel.id, {
                        onSuccess: () => { toast.show('Meta apagada.'); setConfirmDel(null); },
                      })}>
                Apagar
              </Button>
            </>
          )}
        >
          <p className="field-hint">
            O contador desta e das semanas anteriores vai embora com ela. Não dá para desfazer.
          </p>
        </Sheet>
      )}
    </>
  );
}

function GoalSection({ title, dot, hint, goals, onBump, onEdit, onDelete }: {
  title: string;
  dot?: string;
  hint?: string;
  goals: Goal[];
  onBump: (g: Goal, delta: number) => void;
  onEdit: (g: Goal) => void;
  onDelete: (g: Goal) => void;
}) {
  return (
    <section className="stack goal-section">
      <div className="section-head">
        <h2 className="section-head__title">{dot && <span className="agenda-dot" style={{ background: dot }} aria-hidden />} {title}</h2>
      </div>
      {hint && <p className="meta dim goal-section__hint">{hint}</p>}

      {goals.map((g) => (
        <article key={g.id} className={`goal-card${g.done ? ' is-done' : ''}`}>
          <div className="goal-card__top">
            <span className="goal-card__title">
              {g.category && <span className="dot" style={{ background: g.category.color }} aria-hidden />}
              {g.title}
            </span>
            {g.canEdit !== false && (
              <div className="goal-card__actions">
                <IconButton label={`Editar ${g.title}`} onClick={() => onEdit(g)}>
                  <Pencil size={17} />
                </IconButton>
                <IconButton label={`Apagar ${g.title}`} danger onClick={() => onDelete(g)}>
                  <Trash2 size={17} />
                </IconButton>
              </div>
            )}
          </div>

          <div className="goal-card__counter">
            <span className="goal-card__count tnum">
              {g.count}<span className="goal-card__target">de {g.target}</span>
            </span>
            {g.canMark !== false && <div className="goal-card__steps">
              <IconButton label={`Diminuir ${g.title}`} className="goal-card__step" disabled={g.count === 0}
                          onClick={() => onBump(g, -1)}>
                <Minus size={18} />
              </IconButton>
              <IconButton label={`Contar mais um em ${g.title}`} className="goal-card__step goal-card__step--plus"
                          onClick={() => onBump(g, 1)}>
                <Plus size={18} />
              </IconButton>
            </div>}
          </div>
          {g.agenda && g.createdBy && !g.createdBy.isMe && <p className="meta dim">por {g.createdBy.name}</p>}

          <Meter value={g.count} max={g.target} label={`${g.title}: ${g.count} de ${g.target}`} />
        </article>
      ))}
    </section>
  );
}
