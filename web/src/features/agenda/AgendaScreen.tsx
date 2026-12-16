/**
 * Agenda (N5 + N8).
 *
 * *Rotinas* e *Eventos* eram duas abas mostrando **a mesma tabela `Task`** com um
 * filtro diferente, e cada uma tinha seu próprio modal de 400 e 250 linhas. Viraram
 * uma lista com um segmento em cima. `/rotinas` e `/eventos` redirecionam para cá.
 *
 * N8: gerenciar categorias morava dentro da aba Rotinas, que deixou de existir. O
 * lugar certo é aqui, onde as categorias são usadas — não no Perfil, que é conta.
 */
import { useMemo, useState } from 'react';
import { ChevronDown, Pause, Pencil, Play, Plus, Search, Tag, Trash2 } from 'lucide-react';
import { AgendaSwitcher } from '../../components/AgendaSwitcher';
import { AppNav } from '../../components/AppNav';
import { CreatedBy } from '../../components/Byline';
import { Sheet } from '../../components/Sheet';
import {
  Badge, Button, Chip, Empty, IconButton, Input, ListSkeleton, Segmented,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import { ItemForm, draftFromItem, emptyDraft } from '../items/ItemForm';
import { PauseSheet, isPaused } from './PauseSheet';
import { DeleteConfirm } from './DeleteConfirm';
import {
  useCategories, useDeleteCategory, useDeleteItem, useItems, useSaveCategory,
} from '../../lib/hooks';
import { formatDayMonth, formatTimeRange, nextOccurrenceISO, todayISO } from '../../lib/date';
import { CATEGORY_COLORS, DAY_NAMES, MONTH_NAMES_FULL } from '../../lib/constants';
import { tap } from '../../lib/motion';
import type { Category, Item, ItemDraft } from '../../lib/types';

type Tab = 'all' | 'recurring' | 'scheduled';

export function AgendaScreen() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string; draft: ItemDraft } | null>(null);
  const [delFor, setDelFor] = useState<Item | null>(null);
  const [pauseFor, setPauseFor] = useState<Item | null>(null);
  const [manageCats, setManageCats] = useState(false);
  const [verPassados, setVerPassados] = useState(false);

  const { data: items = [], isLoading } = useItems('all');
  const { data: categories = [] } = useCategories();
  const onError = (m: string) => toast.error(m);
  const del = useDeleteItem(onError);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items
      .filter((i) => (tab === 'all' ? true
        : tab === 'recurring' ? i.type === 'RECURRING' : i.type === 'SCHEDULED'))
      .filter((i) => (cat ? i.categoryId === cat : true))
      .filter((i) => (needle ? i.title.toLowerCase().includes(needle) : true))
      /*
       * TUDO em ordem de data: a próxima vez que o item cai.
       *
       * Antes só EVENTO ordenava por data; rotina caía num ramo que comparava a
       * hora do dia. Numa categoria de aniversários — que são rotinas ANUAIS,
       * todas marcadas às 10h — isso dava empate em tudo, e a lista saía na ordem
       * em que o banco devolveu: 21 de fevereiro, 20 de julho, 10 de fevereiro.
       *
       * Hora e título só desempatam, para a ordem não dançar entre recargas.
       */
      .sort((a, b) => {
        const da = nextOccurrenceISO(a);
        const db = nextOccurrenceISO(b);
        // O que não tem data nenhuma vai para o fim, não para o começo.
        if (da !== db) {
          if (!da) return 1;
          if (!db) return -1;
          return da.localeCompare(db);
        }
        return a.startTime.localeCompare(b.startTime)
          || a.title.localeCompare(b.title, 'pt-BR');
      });
  }, [items, tab, cat, q]);

  /*
   * O que já passou vai para um grupo próprio, no FIM.
   *
   * A lista ordena pela próxima vez que o item cai, e evento que já passou tem
   * data no passado — ou seja, ia para o topo, acima do que ainda vai
   * acontecer. Numa agenda é ao contrário: o passado não some, mas também não
   * é a primeira coisa que se vê.
   *
   * Rotina nunca cai aqui: a próxima vez dela é sempre hoje ou depois. Quem
   * não tem data nenhuma também não — fica entre os próximos, no fim deles,
   * que é onde a ordenação já o punha.
   */
  const hoje = todayISO();
  const { proximos, passados } = useMemo(() => {
    const adiante: Item[] = [];
    const atras: Item[] = [];
    for (const i of filtered) {
      const quando = nextOccurrenceISO(i, hoje);
      (quando && quando < hoje ? atras : adiante).push(i);
    }
    // Do mais recente para o mais antigo: a semana passada interessa mais do
    // que março.
    atras.reverse();
    return { proximos: adiante, passados: atras };
  }, [filtered, hoje]);

  // Sem nada à frente, o grupo abre sozinho: senão a tela fica em branco com um
  // botão fechado no meio, que é pior do que não ter grupo nenhum.
  const passadosAbertos = verPassados || proximos.length === 0;

  const counts = {
    all: items.length,
    recurring: items.filter((i) => i.type === 'RECURRING').length,
    scheduled: items.filter((i) => i.type === 'SCHEDULED').length,
  };

  /* Um render só: os dois grupos desenham o mesmo cartão. */
  const cartao = (item: Item) => (
          <article key={item.id} className={`item${item.active ? '' : ' is-off'}`}>
              {item.category && (
                <span className="item__bar" style={{ background: item.category.color }} aria-hidden />
              )}
              <div className="item__body">
                <div className="item__title">
                  {item.title}
                  {item.important && <Badge tone="info">importante</Badge>}
                  {!item.active && <Badge>desligada</Badge>}
                  {isPaused(item, hoje) && <Badge>pausada</Badge>}
                </div>
                <div className="item__meta">
                  <span>{describeItem(item)}</span>
                  <span className="tnum">{formatTimeRange(item.startTime, item.endTime) || item.startTime}</span>
                  {(item.agendas ?? []).map((a) => (
                    <span key={a.id} className="item__agenda">
                      <span className="agenda-dot" style={{ background: a.color }} aria-hidden />{a.name}
                    </span>
                  ))}
                  {item.createdBy && item.createdBy.isMe === false && (
                    <CreatedBy name={item.createdBy.name} color={item.agendas?.[0]?.color} />
                  )}
                  {item.category && <span className="item__meta--full">{item.category.name}</span>}
                  {item.steps && item.steps.length > 0 && (
                    <span className="item__meta--full">{item.steps.length} etapas</span>
                  )}
                </div>
              </div>
              <div className="item__actions">
                {item.type === 'RECURRING' && (
                  <IconButton
                    label={isPaused(item, hoje) ? `Pausa de ${item.title}` : `Pausar ${item.title}`}
                    onClick={() => setPauseFor(item)}>
                    {isPaused(item, hoje) ? <Play size={17} /> : <Pause size={17} />}
                  </IconButton>
                )}
                {item.canEdit !== false && (
                  <>
                    <IconButton label={`Editar ${item.title}`}
                                onClick={() => setForm({ id: item.id, draft: draftFromItem(item) })}>
                      <Pencil size={17} />
                    </IconButton>
                    <IconButton label={`Apagar ${item.title}`} danger onClick={() => setDelFor(item)}>
                      <Trash2 size={17} />
                    </IconButton>
                  </>
                )}
              </div>
            </article>
  );

  function confirmarApagar() {
    const item = delFor;
    if (!item) return;
    // A Agenda lista ITENS, não dias: apagar aqui é sempre a coisa inteira. Quem
    // quer tirar um dia só tira na Semana, onde a ocorrência existe.
    del.mutate({ id: item.id, scope: 'all', date: todayISO() }, {
      onSuccess: () => { setDelFor(null); toast.show(`“${item.title}” foi apagada.`); },
    });
  }

  return (
    <>
      <AppNav onCreate={() => setForm({ draft: emptyDraft() })} />

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">Tudo o que existe</div>
            <h1 className="screen-head__title">Rotinas</h1>
          </div>
          <div className="screen-head__actions">
            <Button size="sm" variant="ghost" icon={<Tag size={16} />}
                    onClick={() => setManageCats(true)}>
              Categorias
            </Button>
          </div>
        </header>

        <AgendaSwitcher />

        <div className="stack" style={{ marginBottom: 'var(--sp-6)' }}>
          <Segmented
            ariaLabel="Filtrar por tipo"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'all', label: 'Tudo', count: counts.all },
              { value: 'recurring', label: 'Rotinas', count: counts.recurring },
              { value: 'scheduled', label: 'Eventos', count: counts.scheduled },
            ]}
          />

          <div className="search">
            <Search size={18} className="faint" aria-hidden />
            <input
              className="search__input"
              value={q}
              placeholder="Buscar"
              aria-label="Buscar na agenda"
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          {categories.length > 0 && (
            <div className="filter-row">
              <Chip on={cat === null} onClick={() => setCat(null)}>Tudo</Chip>
              {categories.map((c) => (
                <Chip key={c.id} dot={c.color} on={cat === c.id}
                      onClick={() => setCat(cat === c.id ? null : c.id)}>
                  {c.name}
                </Chip>
              ))}
            </div>
          )}
        </div>

        {isLoading && <ListSkeleton rows={6} />}

        {!isLoading && filtered.length === 0 && (
          <Empty
            title={q.trim() ? `Nada com “${q.trim()}”` : 'Agenda vazia'}
            text={q.trim()
              ? 'Tenta outra palavra, ou limpa o filtro de categoria.'
              : 'Rotina é o que repete; evento é o que tem data. Os dois se criam no mesmo lugar.'}
            action={!q.trim() ? (
              <Button variant="primary" icon={<Plus size={18} />}
                      onClick={() => setForm({ draft: emptyDraft() })}>
                Criar
              </Button>
            ) : undefined}
          />
        )}

        {!isLoading && proximos.length > 0 && (
          <div className="agenda-grid">{proximos.map(cartao)}</div>
        )}

        {!isLoading && passados.length > 0 && (
          <section className="past">
            <button
              type="button"
              className="past__toggle"
              aria-expanded={passadosAbertos}
              disabled={proximos.length === 0}
              onClick={() => { tap(); setVerPassados((v) => !v); }}
            >
              <ChevronDown
                size={16} aria-hidden
                className={`past__chev${passadosAbertos ? ' is-open' : ''}`}
              />
              Já passaram
              <span className="past__count tnum">{passados.length}</span>
            </button>

            {passadosAbertos && (
              <div className="agenda-grid past__list">{passados.map(cartao)}</div>
            )}
          </section>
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

      {pauseFor && (
        <PauseSheet
          item={pauseFor}
          onClose={() => setPauseFor(null)}
          onError={onError}
          onDone={(m) => toast.show(m)}
        />
      )}

      {delFor && (
        <DeleteConfirm
          item={delFor}
          loading={del.isPending}
          onCancel={() => setDelFor(null)}
          onConfirm={confirmarApagar}
        />
      )}

      <CategorySheet open={manageCats} onClose={() => setManageCats(false)}
                     categories={categories} onError={onError}
                     onDone={(m) => toast.show(m)} />
    </>
  );
}

/** `['Seg','Qua','Sex']` → `Seg, Qua e Sex`. Em português a última vem com "e". */
function listPt(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

/** "Toda semana · Ter e Qui", "3ª segunda do mês", "9/12" — em português. */
function describeItem(item: Item): string {
  if (item.type === 'SCHEDULED') {
    if (!item.date) return 'evento';
    return item.endDate && item.endDate !== item.date
      ? `${formatDayMonth(item.date)} → ${formatDayMonth(item.endDate)}`
      : formatDayMonth(item.date);
  }

  // `DAY_NAMES` é indexado por dia da semana (0=dom), que é como a API guarda
  // `weekdays`. `orderedDayNames()` é a ORDEM de exibição da grade e não serve aqui:
  // indexar um pelo outro era o bug que mostrava "toda Seg" para uma rotina de domingo.
  const days = [...item.weekdays].sort((a, b) => a - b).map((d) => DAY_NAMES[d] ?? String(d));

  switch (item.recurrenceType) {
    case 'weekly':
      return item.weekdays.length === 7 ? 'todos os dias' : `toda semana · ${listPt(days)}`;
    case 'biweekly':
      return `a cada 2 semanas · ${listPt(days)}`;
    case 'monthly_date':
      return `dia ${item.monthlyDay} de cada mês`;
    case 'monthly_weekday': {
      const which = item.monthlyWeek === -1 ? 'última' : `${item.monthlyWeek}ª`;
      return `${which} ${DAY_NAMES[item.monthlyWeekday ?? 0]} do mês`;
    }
    case 'yearly':
      return `${item.monthlyDay} de ${MONTH_NAMES_FULL[(item.yearlyMonth ?? 1) - 1]}`;
    default:
      return 'rotina';
  }
}

/** N8: criar, renomear e apagar categoria, no lugar onde elas são usadas. */
function CategorySheet({ open, onClose, categories, onError, onDone }: {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  onError: (m: string) => void;
  onDone: (m: string) => void;
}) {
  const save = useSaveCategory(onError);
  const del = useDeleteCategory(onError);
  const [draft, setDraft] = useState<{ id?: string; name: string; color: string } | null>(null);

  return (
    <Sheet open={open} onClose={onClose} title="Categorias">
      <div className="stack">
        {categories.length === 0 && (
          <p className="field-hint">
            Categoria é o que dá cor aos itens e liga uma meta ao que você risca.
          </p>
        )}

        {categories.map((c) => (
          <div key={c.id} className="cat-row">
            <span className="dot dot--lg" style={{ background: c.color }} aria-hidden />
            <span className="cat-row__name">{c.name}</span>
            <IconButton label={`Editar ${c.name}`}
                        onClick={() => setDraft({ id: c.id, name: c.name, color: c.color })}>
              <Pencil size={16} />
            </IconButton>
            <IconButton label={`Apagar ${c.name}`} danger
                        onClick={() => del.mutate(c.id, {
                          onSuccess: () => onDone(`“${c.name}” foi apagada.`),
                        })}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}

        {draft ? (
          <div className="stack" style={{ paddingTop: 'var(--sp-4)' }}>
            <Input value={draft.name} autoFocus placeholder="Nome"
                   aria-label="Nome da categoria"
                   onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <div className="color-row" role="radiogroup" aria-label="Cor">
              {CATEGORY_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={draft.color === color}
                  aria-label={color}
                  className={`swatch${draft.color === color ? ' is-on' : ''}`}
                  style={{ background: color }}
                  onClick={() => setDraft({ ...draft, color })}
                />
              ))}
            </div>
            <div className="row" style={{ gap: 'var(--sp-3)' }}>
              <Button variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>
              <Button variant="primary" className="grow" loading={save.isPending}
                      onClick={() => {
                        const name = draft.name.trim();
                        if (!name) { onError('Dá um nome para a categoria.'); return; }
                        save.mutate({ id: draft.id, name, color: draft.color }, {
                          onSuccess: () => { onDone('Categoria salva.'); setDraft(null); },
                        });
                      }}>
                Salvar
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="ghost" icon={<Plus size={16} />}
                  onClick={() => setDraft({ name: '', color: CATEGORY_COLORS[0] })}>
            Nova categoria
          </Button>
        )}
      </div>
    </Sheet>
  );
}
