/**
 * `ItemForm` — o formulário único (U1 + U2 + F1 + F2 + F3 + F5).
 *
 * Substitui o `TaskModal` (~400 linhas) e o `EventModal` (~250 linhas), que eram dois
 * paredões de até 15 campos e 5 toggles numa coluna só. Aqui:
 *
 *  U1  "Repetição" é o **primeiro campo depois do título** e o resto do formulário se
 *      adapta a ele. No envio, "Não repete" vira `type: 'SCHEDULED'` e qualquer outra
 *      opção vira `'RECURRING'`. O banco não muda: a unificação é de interface.
 *  U2  Dois níveis. *Essencial* sempre visível (título · repetição · dia(s) · hora ·
 *      categoria); *Mais opções* recolhido (descrição · checklist · lembrete ·
 *      importante · pausar · ativo).
 *  F1  A linha de cima aceita linguagem natural e **preenche os campos visíveis** —
 *      nunca salva direto. A pessoa vê o que o parser entendeu antes de confirmar.
 *  F2  Categoria também em evento, que é pré-requisito dos feriados da Etapa 4.
 *  F3  Duplicar é só abrir com `initial` e sem `id`.
 *  F5  Fechar com alteração não salva pergunta antes.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Clock, GripVertical, Plus, Sparkles, X } from 'lucide-react';
import { describeParsed, parseNaturalInput } from '@shared/naturalInput';
import { Sheet } from '../../components/Sheet';
import { CategoryPicker } from '../../components/CategoryPicker';
import {
  Badge, Button, Chip, Field, Input, Select, SwitchRow, Textarea,
} from '../../components/ui';
import { useAgendas, useSaveItem } from '../../lib/hooks';
import { currentAgenda } from '../../store/agendaFilter';
import { addDaysISO, mondayOfISO, orderedDayNames, orderedWeekdays, todayISO } from '../../lib/date';
import { DAY_NAMES, MONTH_NAMES_FULL, REMINDER_OPTIONS, COUNTDOWN_OPTIONS } from '../../lib/constants';
import type { Item, ItemDraft, Recurrence } from '../../lib/types';

/** As cinco pílulas. "Não repete" não é um `recurrenceType`: é `type: SCHEDULED`. */
type RepeatChoice = 'none' | Recurrence;

const REPEAT_LABELS: [RepeatChoice, string][] = [
  ['none', 'Não repete'],
  ['weekly', 'Semanal'],
  ['biweekly', 'Quinzenal'],
  ['monthly_date', 'Mensal'],
  ['yearly', 'Anual'],
];

const WEEK_OF_MONTH = [
  [1, '1ª'], [2, '2ª'], [3, '3ª'], [4, '4ª'], [-1, 'última'],
] as const;

export function emptyDraft(date = todayISO()): ItemDraft {
  return {
    title: '',
    type: 'SCHEDULED',
    recurrenceType: 'weekly',
    weekdays: [],
    date,
    endDate: null,
    startTime: '09:00',
    endTime: '',
    categoryId: null,
    notes: '',
    steps: [],
    reminder: true,
    reminderMin: 60,
    important: false,
    countdownDays: null,
    active: true,
    pausedUntil: null,
    biweeklyAnchor: null,
    monthlyDay: null,
    monthlyWeekday: null,
    monthlyWeek: null,
    yearlyMonth: null,
    // Pré-seleção = o filtro do topo (Todas → Pessoal).
    inPersonal: currentAgenda() === 'all' || currentAgenda() === 'personal',
    agendaIds: currentAgenda() === 'all' || currentAgenda() === 'personal' ? [] : [currentAgenda()],
    mine: true,
  };
}

export function draftFromItem(item: Item): ItemDraft {
  return {
    title: item.title,
    type: item.type,
    recurrenceType: item.recurrenceType ?? 'weekly',
    weekdays: item.weekdays ?? [],
    date: item.date ?? todayISO(),
    endDate: item.endDate ?? null,
    startTime: item.startTime,
    endTime: item.endTime ?? '',
    categoryId: item.categoryId ?? null,
    notes: item.notes ?? '',
    steps: (item.steps ?? []).map((s) => ({ id: s.id, title: s.title })),
    reminder: item.reminder,
    reminderMin: item.reminderMin,
    important: item.important,
    countdownDays: item.countdownDays ?? null,
    active: item.active,
    pausedUntil: item.pausedUntil ?? null,
    biweeklyAnchor: item.biweeklyAnchor ?? null,
    monthlyDay: item.monthlyDay ?? null,
    monthlyWeekday: item.monthlyWeekday ?? null,
    monthlyWeek: item.monthlyWeek ?? null,
    yearlyMonth: item.yearlyMonth ?? null,
    inPersonal: item.inPersonal ?? true,
    agendaIds: (item.agendas ?? []).map((a) => a.id),
    mine: item.createdBy ? item.createdBy.isMe !== false : true,
  };
}

function repeatOf(d: ItemDraft): RepeatChoice {
  return d.type === 'SCHEDULED' ? 'none' : d.recurrenceType;
}

export type ItemFormProps = {
  open: boolean;
  onClose: () => void;
  /** Sem `id` é criação — é assim que "Duplicar" (F3) funciona. */
  id?: string;
  initial?: ItemDraft;
  onSaved?: () => void;
  onError: (msg: string) => void;
};

export function ItemForm({ open, onClose, id, initial, onSaved, onError }: ItemFormProps) {
  const base = useMemo(() => initial ?? emptyDraft(), [initial]);
  const [draft, setDraft] = useState<ItemDraft>(base);
  const [more, setMore] = useState(false);
  const [nl, setNl] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const pristine = useRef(base);

  const save = useSaveItem(onError);
  const { data: agendas = [] } = useAgendas();
  // Só dá para pôr o item onde se pode criar (Ver não cria) — mas mantém as que ele já está.
  const escolhiveis = agendas.filter((a) => a.role !== 'VIEW' || draft.agendaIds.includes(a.id));
  const mostrarAgendas = escolhiveis.length > 0;

  useEffect(() => {
    if (!open) return;
    setDraft(base);
    pristine.current = base;
    setNl('');
    setMore(false);
    setTitleError(null);
  }, [open, base]);

  const repeat = repeatOf(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(pristine.current);

  function set<K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  /** Troca a pílula de repetição e arruma os campos que ela comanda. */
  function setRepeat(choice: RepeatChoice) {
    setDraft((d) => {
      if (choice === 'none') return { ...d, type: 'SCHEDULED' };
      const next: ItemDraft = { ...d, type: 'RECURRING', recurrenceType: choice };
      if ((choice === 'weekly' || choice === 'biweekly') && next.weekdays.length === 0) {
        next.weekdays = [new Date(`${d.date}T12:00:00`).getDay()];
      }
      if (choice === 'biweekly' && !next.biweeklyAnchor) {
        // Âncora = a segunda-feira da semana da data escolhida, em data LOCAL. O bug
        // antigo (F12) gravava `new Date().toISOString()`, que à noite dava um dia a
        // mais e deslocava a paridade inteira da rotina.
        next.biweeklyAnchor = mondayOfISO(d.date);
      }
      if (choice === 'monthly_date' && next.monthlyDay == null) {
        next.monthlyDay = Number(d.date.slice(8, 10));
      }
      if (choice === 'monthly_weekday') {
        next.monthlyWeekday ??= new Date(`${d.date}T12:00:00`).getDay();
        next.monthlyWeek ??= Math.ceil(Number(d.date.slice(8, 10)) / 7);
      }
      if (choice === 'yearly') {
        next.monthlyDay ??= Number(d.date.slice(8, 10));
        next.yearlyMonth ??= Number(d.date.slice(5, 7));
      }
      return next;
    });
  }

  /** F1: o parser preenche o formulário; quem confirma é a pessoa. */
  function applyNatural() {
    const parsed = parseNaturalInput(nl);
    if (!parsed.title && parsed.matched.length === 0) return;
    setDraft((d) => {
      const next: ItemDraft = { ...d };
      if (parsed.title) next.title = parsed.title;
      next.type = parsed.type;
      if (parsed.recurrenceType) next.recurrenceType = parsed.recurrenceType;
      if (parsed.weekdays.length > 0) next.weekdays = parsed.weekdays;
      if (parsed.date) next.date = parsed.date;
      if (parsed.startTime) next.startTime = parsed.startTime;
      if (parsed.endTime) next.endTime = parsed.endTime;
      if (parsed.monthlyDay != null) next.monthlyDay = parsed.monthlyDay;
      if (parsed.yearlyMonth != null) next.yearlyMonth = parsed.yearlyMonth;
      // Sem estes dois, "toda primeira segunda do mês" marcava a recorrência
      // mensal-por-dia-da-semana e deixava QUAL semana e QUAL dia em branco — e
      // a API recusa, com razão. O parser reconhecia e o formulário descartava.
      if (parsed.monthlyWeek != null) next.monthlyWeek = parsed.monthlyWeek;
      if (parsed.monthlyWeekday != null) next.monthlyWeekday = parsed.monthlyWeekday;
      if (parsed.important) next.important = true;
      if (next.type === 'RECURRING' && next.recurrenceType === 'biweekly' && !next.biweeklyAnchor) {
        next.biweeklyAnchor = mondayOfISO(next.date);
      }
      return next;
    });
    setNl('');
  }

  const preview = nl.trim() ? describeParsed(parseNaturalInput(nl), DAY_NAMES) : null;

  function toggleWeekday(d: number) {
    setDraft((prev) => ({
      ...prev,
      weekdays: prev.weekdays.includes(d)
        ? prev.weekdays.filter((x) => x !== d)
        : [...prev.weekdays, d].sort((a, b) => a - b),
    }));
  }

  function submit() {
    const title = draft.title.trim();
    if (!title) {
      setTitleError('Dá um nome para saber o que é.');
      return;
    }
    if (draft.type === 'RECURRING'
        && (draft.recurrenceType === 'weekly' || draft.recurrenceType === 'biweekly')
        && draft.weekdays.length === 0) {
      setTitleError(null);
      onError('Escolhe pelo menos um dia da semana.');
      return;
    }

    if (!draft.inPersonal && draft.agendaIds.length === 0) {
      onError('Escolhe pelo menos uma agenda para o item.');
      return;
    }

    const body = {
      agendaIds: draft.agendaIds,
      // Só quem criou decide a Pessoal; categoria e lembrete também são dele.
      ...(draft.mine ? { inPersonal: draft.inPersonal } : {}),
      title,
      type: draft.type,
      weekdays: draft.type === 'RECURRING' ? draft.weekdays : [],
      date: draft.date,
      endDate: draft.endDate,
      startTime: draft.startTime,
      endTime: draft.endTime || undefined,
      reminder: draft.reminder,
      reminderMin: draft.reminderMin,
      ...(draft.mine ? { categoryId: draft.categoryId } : {}),
      active: draft.active,
      notes: draft.notes,
      recurrenceType: draft.type === 'RECURRING' ? draft.recurrenceType : 'weekly',
      biweeklyAnchor: draft.recurrenceType === 'biweekly' ? draft.biweeklyAnchor : null,
      monthlyDay: draft.monthlyDay,
      monthlyWeekday: draft.monthlyWeekday,
      monthlyWeek: draft.monthlyWeek,
      yearlyMonth: draft.yearlyMonth,
      important: draft.important,
      countdownDays: draft.important ? draft.countdownDays : null,
      pausedUntil: draft.pausedUntil,
      steps: draft.steps.filter((s) => s.title.trim()).map((s) => ({ id: s.id, title: s.title.trim() })),
    };

    save.mutate({ id, body }, {
      onSuccess: () => {
        pristine.current = draft;   // já salvou: fechar não precisa mais avisar
        onSaved?.();
        onClose();
      },
    });
  }

  // F5: fechar com alteração não salva pergunta antes. Sem isso, um toque errado no
  // fundo da folha joga fora um formulário inteiro sem dizer nada.
  function confirmClose() {
    if (!dirty) return true;
    return window.confirm('Você tem alterações não salvas. Fechar e perder?');
  }

  const dayNames = orderedDayNames();
  const dayOrder = orderedWeekdays();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      confirmClose={confirmClose}
      title={id ? 'Editar' : 'Novo'}
      footer={(
        <>
          <Button variant="ghost" onClick={() => { if (confirmClose()) onClose(); }}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            className="grow"
            loading={save.isPending}
            onClick={submit}
          >
            {id ? 'Salvar' : 'Criar'}
          </Button>
        </>
      )}
    >
      <div className="stack-lg">
        {/* ─── F1: linguagem natural ─────────────────────────────────── */}
        {!id && (
          <div className="col" style={{ gap: 'var(--sp-2)' }}>
            <div className="nl-field">
              <div className="nl-row">
                <span className="nl-spark" aria-hidden><Sparkles size={16} /></span>
                <input
                  className="nl-input"
                  value={nl}
                  placeholder="Ex.: academia terça 7h toda semana"
                  onChange={(e) => setNl(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyNatural(); } }}
                  aria-label="Descrever em uma frase"
                />
                <Button size="sm" disabled={!nl.trim()} onClick={applyNatural}>
                  Usar
                </Button>
              </div>
            </div>
            {preview && (
              <span className="field-hint">
                Entendi: <strong>{preview}</strong>. Confira abaixo antes de criar.
              </span>
            )}
          </div>
        )}

        {/* ─── o que é ──────────────────────────────────────────────── */}
        <section className="form-sec">
          <h3 className="form-sec__title">O item</h3>
          <Field label="O quê" error={titleError ?? undefined}>
            {({ id: fid, invalid, describedBy }) => (
              <Input
                id={fid}
                value={draft.title}
                autoFocus={!id}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                placeholder="Academia"
                onChange={(e) => { set('title', e.target.value); setTitleError(null); }}
              />
            )}
          </Field>

        </section>

        {/* ─── quando ───────────────────────────────────────────────── */}
        <section className="form-sec">
          <h3 className="form-sec__title">Quando</h3>

          <div className="col" style={{ gap: 'var(--sp-3)' }}>
            <span className="form-label">Repetição</span>
            {/* `repeat-row` e não `filter-row`: aquela rola de lado, e aqui a
                opção escondida à direita era "Anual" — uma escolha que a pessoa
                não encontrava porque nada indicava que havia mais. */}
            <div className="repeat-row">
              {REPEAT_LABELS.map(([value, label]) => (
                <Chip
                  key={value}
                  strong
                  large
                  on={repeat === value}
                  onClick={() => setRepeat(value)}
                >
                  {label}
                </Chip>
              ))}
            </div>
          </div>

          {/* os campos que a repetição comanda */}
          {repeat === 'none' && (
            <div className="field-pair field-pair--wide">
              <Field label="Quando">
                {({ id: fid }) => (
                  <DataHora id={fid} type="date" value={draft.date}
                            vazio="Escolher o dia"
                            onChange={(v) => set('date', v)} />
                )}
              </Field>
              <Field label="Termina em" hint="Só para evento de vários dias">
                {({ id: fid }) => (
                  <DataHora id={fid} type="date" value={draft.endDate ?? ''}
                            min={draft.date} vazio="Sem data de término"
                            onChange={(v) => set('endDate', v || null)}
                            aoLimpar={() => set('endDate', null)} />
                )}
              </Field>
            </div>
          )}

          {(repeat === 'weekly' || repeat === 'biweekly') && (
            <div className="col" style={{ gap: 'var(--sp-3)' }}>
              <span className="form-label">Em quais dias</span>
              <div className="day-choice">
                {dayOrder.map((d, i) => (
                  <Chip key={d} on={draft.weekdays.includes(d)} onClick={() => toggleWeekday(d)}>
                    {dayNames[i]}
                  </Chip>
                ))}
              </div>
              {repeat === 'biweekly' && (
                <span className="field-hint">
                  A cada duas semanas, contando a partir da semana de{' '}
                  {(draft.biweeklyAnchor ?? mondayOfISO(draft.date)).split('-').reverse().join('/')}.
                </span>
              )}
            </div>
          )}

          {repeat === 'monthly_date' && (
            <Field label="Dia do mês">
              {({ id: fid }) => (
                <Input id={fid} type="number" min={1} max={31} value={draft.monthlyDay ?? 1}
                       onChange={(e) => set('monthlyDay', Number(e.target.value))} />
              )}
            </Field>
          )}

          {repeat === 'monthly_weekday' && (
            <div className="field-pair">
              <Field label="Semana">
                {({ id: fid }) => (
                  <Select id={fid} value={String(draft.monthlyWeek ?? 1)}
                          onChange={(e) => set('monthlyWeek', Number(e.target.value))}>
                    {WEEK_OF_MONTH.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Dia">
                {({ id: fid }) => (
                  <Select id={fid} value={String(draft.monthlyWeekday ?? 1)}
                          onChange={(e) => set('monthlyWeekday', Number(e.target.value))}>
                    {DAY_NAMES.map((n, i) => <option key={i} value={i}>{n}</option>)}
                  </Select>
                )}
              </Field>
            </div>
          )}

          {repeat === 'yearly' && (
            <div className="field-pair">
              <Field label="Dia">
                {({ id: fid }) => (
                  <Input id={fid} type="number" min={1} max={31} value={draft.monthlyDay ?? 1}
                         onChange={(e) => set('monthlyDay', Number(e.target.value))} />
                )}
              </Field>
              <Field label="Mês">
                {({ id: fid }) => (
                  <Select id={fid} value={String(draft.yearlyMonth ?? 1)}
                          onChange={(e) => set('yearlyMonth', Number(e.target.value))}>
                    {MONTH_NAMES_FULL.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
                  </Select>
                )}
              </Field>
            </div>
          )}

          {repeat !== 'none' && (
            <Field label="A partir de" hint="Nada aparece antes desta data">
              {({ id: fid }) => (
                <Input id={fid} type="date" value={draft.date}
                       onChange={(e) => set('date', e.target.value)} />
              )}
            </Field>
          )}

          {/* Sem rótulo de grupo em cima: "Começa" e "Termina" estão no mesmo
              nível de "Quando" e "Termina em", e um terceiro rótulo com o
              mesmo tipo só acrescentava uma linha que não hierarquiza nada. */}
          <div className="field-pair field-pair--tight">
            <Field label="Começa">
              {({ id: fid }) => (
                <DataHora id={fid} type="time" value={draft.startTime}
                          vazio="Sem hora"
                          onChange={(v) => set('startTime', v)} />
              )}
            </Field>
            <Field label="Termina">
              {({ id: fid }) => (
                <DataHora id={fid} type="time" value={draft.endTime}
                          vazio="Sem hora"
                          onChange={(v) => set('endTime', v)}
                          aoLimpar={() => set('endTime', '')} />
              )}
            </Field>
          </div>
        </section>

        {/* ─── como aparece ─────────────────────────────────────────── */}
        {mostrarAgendas && (
          <section className="form-sec">
            <h3 className="form-sec__title">Em quais agendas</h3>
            <div className="agenda-tags" role="group" aria-label="Agendas do item">
              {draft.mine && (
                <button type="button" className="chip chip--lg" aria-pressed={draft.inPersonal}
                        onClick={() => set('inPersonal', !draft.inPersonal)}>
                  Pessoal
                </button>
              )}
              {escolhiveis.map((a) => {
                const on = draft.agendaIds.includes(a.id);
                return (
                  <button key={a.id} type="button" className="chip chip--lg" aria-pressed={on}
                          onClick={() => set('agendaIds', on ? draft.agendaIds.filter((x) => x !== a.id) : [...draft.agendaIds, a.id])}>
                    <span className="agenda-dot" style={{ background: a.color }} aria-hidden /> {a.name}
                  </button>
                );
              })}
            </div>
            <p className="form-hint">É um item só: editar ou apagar vale em todas as agendas dele.</p>
          </section>
        )}

        {draft.mine && (
        <section className="form-sec">
          <h3 className="form-sec__title">Categoria</h3>

          {/* F2: categoria também em evento. Virou botão que abre (dez/2026),
              pelo mesmo motivo da Semana — e aqui com um ganho a mais: dá para
              criar a categoria sem abandonar o formulário pela metade.
              O rótulo interno saiu: o título do bloco já diz isto, e dois
              "Categoria" empilhados eram ruído. */}
          <div>
              <CategoryPicker
                variant="pick"
                value={draft.categoryId ?? null}
                onChange={(id) => set('categoryId', id)}
                onError={onError}
              />
          </div>
        </section>
        )}

        {/* ─── U2: mais opções ───────────────────────────────────────── */}
        <div className="stack">
          <button type="button" className="disclosure" aria-expanded={more}
                  onClick={() => setMore((m) => !m)}>
            <span>Mais opções</span>
            {!more && summarize(draft) && <Badge>{summarize(draft)}</Badge>}
          </button>

          {more && (
            <div className="stack-lg">
              <Field label="Descrição">
                {({ id: fid }) => (
                  <Textarea id={fid} rows={3} value={draft.notes}
                            placeholder="Detalhes, link, endereço…"
                            onChange={(e) => set('notes', e.target.value)} />
                )}
              </Field>

              <ChecklistEditor
                steps={draft.steps}
                onChange={(steps) => set('steps', steps)}
              />

              <SwitchRow
                label="Lembrete"
                hint="Notificação no celular antes da hora"
                on={draft.reminder}
                onChange={(v) => set('reminder', v)}
              >
                <Field label="Quando avisar">
                  {({ id: fid }) => (
                    <Select id={fid} value={String(draft.reminderMin)}
                            onChange={(e) => set('reminderMin', Number(e.target.value))}>
                      {REMINDER_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  )}
                </Field>
              </SwitchRow>

              <SwitchRow
                label="Importante"
                hint="Contagem regressiva no lembrete"
                on={draft.important}
                onChange={(v) => set('important', v)}
              >
                <Field label="Avisar a partir de">
                  {({ id: fid }) => (
                    <Select id={fid} value={String(draft.countdownDays ?? 0)}
                            onChange={(e) => set('countdownDays', Number(e.target.value) || null)}>
                      {COUNTDOWN_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </Select>
                  )}
                </Field>
              </SwitchRow>

              {draft.type === 'RECURRING' && (
                <SwitchRow
                  label="Pausar por um tempo"
                  hint="Some da Semana até a data, sem apagar nada"
                  on={draft.pausedUntil !== null}
                  onChange={(v) => set('pausedUntil', v ? addDaysISO(todayISO(), 7) : null)}
                >
                  <Field label="Pausada até">
                    {({ id: fid }) => (
                      <Input id={fid} type="date" value={draft.pausedUntil ?? ''}
                             onChange={(e) => set('pausedUntil', e.target.value || null)} />
                    )}
                  </Field>
                </SwitchRow>
              )}

              <SwitchRow
                label="Ativa"
                hint="Desligada, não aparece em lugar nenhum"
                on={draft.active}
                onChange={(v) => set('active', v)}
              />
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/**
 * Um campo de data ou de hora. Não é um `<Input type="date">` solto porque,
 * no iOS, esse controle não se deixa vestir:
 *
 * - **vazio, ele não existe.** O valor mora em `::-webkit-date-and-time-value`,
 *   que sem valor tem altura zero: a caixa colapsa e sobra um buraco entre o
 *   rótulo e a dica. Era o que acontecia com "Termina em".
 * - **cheio, sai centralizado** e numa data longa ("19 de jun. de 2026"), que
 *   não é o formato do resto do app.
 * - **não há como esvaziar.** O seletor do iOS não tem "apagar" e não há
 *   teclado: uma data de término posta por engano era definitiva.
 *
 * Então a CAIXA é nossa (ver `.dt`, em components.css) e lá o input fica por
 * cima, invisível, só como alvo de toque que abre o seletor do sistema. No
 * Chrome o nativo funciona e continua à vista.
 */
function DataHora({
  id, type, value, min, vazio, onChange, aoLimpar,
}: {
  id?: string;
  type: 'date' | 'time';
  value: string;
  min?: string;
  /** O que se lê quando não há valor. É a única pista no iOS. */
  vazio: string;
  onChange: (v: string) => void;
  /** Só nos campos opcionais — sem isto o "×" não aparece. */
  aoLimpar?: () => void;
}) {
  const cheio = value !== '';
  return (
    <div className={`dt${cheio ? ' dt--cheio' : ''}`}>
      <Input
        id={id}
        type={type}
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="dt__texto" aria-hidden>
        {cheio ? porExtenso(type, value) : vazio}
      </span>
      <span className="dt__icone" aria-hidden>
        {type === 'date' ? <CalendarDays size={18} /> : <Clock size={18} />}
      </span>
      {cheio && aoLimpar && (
        <button type="button" className="dt__limpar" onClick={aoLimpar}
                aria-label={`Limpar ${type === 'date' ? 'a data' : 'a hora'}`}>
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** `2026-06-19` → `19/06/2026`. Hora já vem pronta. */
function porExtenso(type: 'date' | 'time', value: string): string {
  return type === 'time' ? value : value.split('-').reverse().join('/');
}
/** Resumo do que está escondido em "Mais opções", para não virar gaveta cega. */
function summarize(d: ItemDraft): string {
  const bits: string[] = [];
  if (d.steps.length > 0) bits.push(`${d.steps.length} etapa${d.steps.length > 1 ? 's' : ''}`);
  if (d.reminder) bits.push('lembrete');
  if (d.important) bits.push('importante');
  if (d.pausedUntil) bits.push('pausada');
  if (!d.active) bits.push('desligada');
  return bits.join(' · ');
}

function ChecklistEditor({ steps, onChange }: {
  steps: { id?: string; title: string }[];
  onChange: (steps: { id?: string; title: string }[]) => void;
}) {
  return (
    <div className="col" style={{ gap: 'var(--sp-3)' }}>
      <span className="form-label">Checklist</span>
      {steps.map((s, i) => (
        <div className="step-row" key={s.id ?? `new-${i}`}>
          <GripVertical size={16} className="faint" aria-hidden />
          <Input
            value={s.title}
            placeholder={`Etapa ${i + 1}`}
            aria-label={`Etapa ${i + 1}`}
            onChange={(e) => onChange(steps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
          />
          <button
            type="button"
            className="btn-icon"
            aria-label={`Remover etapa ${i + 1}`}
            onClick={() => onChange(steps.filter((_, j) => j !== i))}
          >
            <X size={18} />
          </button>
        </div>
      ))}
      <Button size="sm" variant="ghost" icon={<Plus size={16} />}
              onClick={() => onChange([...steps, { title: '' }])}>
        Adicionar etapa
      </Button>
    </div>
  );
}
