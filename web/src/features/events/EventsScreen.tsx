import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Bell, CalendarDays, Search, ArrowRight, X, ChevronDown, ChevronUp, Star, ListChecks, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { AppNav } from '../../components/AppNav';
import { TaskRowSkeleton } from '../../components/Skeleton';
import { EVENT_COLOR, MONTH_NAMES } from '../../lib/constants';
import { ChecklistFieldEditor, type ChecklistStep } from '../../components/ChecklistFieldEditor';

type EventStep = { id: string; title: string };

export type Event = {
  id: string;
  title: string;
  date?: string | null;
  endDate?: string | null;
  startTime: string;
  endTime?: string | null;
  reminder: boolean;
  reminderMin: number;
  important: boolean;
  countdownDays?: number | null;
  active: boolean;
  notes?: string | null;
  steps?: EventStep[];
};

const REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: 5,   label: '5 min antes' },
  { value: 10,  label: '10 min antes' },
  { value: 15,  label: '15 min antes' },
  { value: 30,  label: '30 min antes' },
  { value: 60,  label: '1 hora antes' },
  { value: 120, label: '2 horas antes' },
  { value: 180, label: '3 horas antes' },
  { value: 360, label: '6 horas antes' },
  { value: 720, label: '12 horas antes' },
];

function formatDate(iso: string) {
  const d = new Date(iso + 'T12:00:00');
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

function formatShort(iso: string) {
  const d = new Date(iso + 'T12:00:00');
  return `${d.getDate()}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type FormData = {
  title: string;
  notes: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reminder: boolean;
  reminderMin: number;
  important: boolean;
  countdownDays: number;
  checklistEnabled: boolean;
  steps: ChecklistStep[];
};
const EMPTY: FormData = { title: '', notes: '', date: todayISO(), endDate: '', startTime: '09:00', endTime: '', reminder: true, reminderMin: 60, important: false, countdownDays: 7, checklistEnabled: false, steps: [] };

export function EventModal({ event, initialDate, onClose, onSaved }: { event: Event | null; initialDate?: string; onClose: () => void; onSaved?: () => void }) {
  const qc = useQueryClient();
  const isEdit = !!event;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [form, setForm] = useState<FormData>(
    event
      ? {
          title: event.title,
          notes: event.notes ?? '',
          date: event.date ?? todayISO(),
          endDate: event.endDate ?? '',
          startTime: event.startTime,
          endTime: event.endTime ?? '',
          reminder: event.reminder,
          reminderMin: event.reminderMin,
          important: event.important ?? false,
          countdownDays: event.countdownDays ?? 7,
          checklistEnabled: (event.steps?.length ?? 0) > 0,
          steps: (event.steps ?? []).map((s) => ({ key: s.id, id: s.id, title: s.title })),
        }
      : (initialDate ? { ...EMPTY, date: initialDate } : EMPTY),
  );
  const [error, setError] = useState('');

  const isMultiDay = form.endDate.length > 0;

  const upsert = useMutation({
    mutationFn: (d: Record<string, unknown>) =>
      isEdit ? api(`/tasks/${event.id}`, { method: 'PATCH', body: JSON.stringify(d) }) : api('/tasks', { method: 'POST', body: JSON.stringify(d) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      // WeekScreen mantém sua própria lista de eventos (['tasks','scheduled']) pro botão de
      // editar/pencil na aba Semana — sem isso ela fica com título/horário desatualizado até
      // o staleTime global expirar sozinho.
      qc.invalidateQueries({ queryKey: ['tasks', 'scheduled'] });
      onSaved?.();
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Erro'),
  });

  const del = useMutation({
    mutationFn: () => api(`/tasks/${event!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['week'] });
      qc.invalidateQueries({ queryKey: ['tasks', 'scheduled'] });
      onClose();
    },
  });

  function submit() {
    if (!form.title.trim()) { setError('Informe o título'); return; }
    if (!form.date) { setError('Informe a data de início'); return; }

    const today = todayISO();
    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    if (!isEdit && form.date < today) {
      setError('Não é possível criar um evento em uma data passada'); return;
    }
    if (!isEdit && form.date === today && form.startTime < currentTime) {
      setError('O horário de início já passou'); return;
    }
    if (form.endTime && form.endTime <= form.startTime) {
      setError('O horário de fim deve ser após o de início'); return;
    }
    if (isMultiDay && form.endDate <= form.date) { setError('Data de fim deve ser após a data de início'); return; }
    if (form.checklistEnabled && form.steps.every((s) => !s.title.trim())) { setError('Adicione pelo menos uma etapa'); return; }
    setError('');
    upsert.mutate({
      title: form.title.trim(),
      notes: form.notes || undefined,
      type: 'SCHEDULED',
      weekdays: [],
      date: form.date,
      endDate: isMultiDay ? form.endDate : undefined,
      startTime: form.startTime,
      endTime: form.endTime || undefined,
      reminder: form.reminder,
      reminderMin: form.reminderMin,
      important: form.important,
      countdownDays: form.important ? form.countdownDays : null,
      active: true,
      steps: form.checklistEnabled
        ? form.steps.filter((s) => s.title.trim()).map((s) => ({ id: s.id, title: s.title.trim() }))
        : [],
    });
  }

  return (
    <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-handle" />
        <div className="modal-header">
          <span className="modal-title">{isEdit ? 'Editar evento' : 'Novo evento'}</span>
          <button className="modal-close" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Título</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ex: Reunião com cliente" />
          </div>

          <div className="field">
            <label className="label">Descrição (opcional)</label>
            <textarea className="input" rows={2} style={{ resize: 'none', minHeight: 60 }} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Anotações sobre este evento…" />
          </div>

          <div>
            <div className="toggle-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <ListChecks size={14} strokeWidth={2} color="var(--brand)" />
                <div>
                  <div className="toggle-label">Checklist</div>
                  <div className="toggle-desc">Divida em etapas — só marca como feito quando tudo estiver concluído</div>
                </div>
              </div>
              <label className="toggle">
                <input type="checkbox" checked={form.checklistEnabled} onChange={(e) => setForm({ ...form, checklistEnabled: e.target.checked })} />
                <div className="toggle-track" />
              </label>
            </div>
            {form.checklistEnabled && (
              <div style={{ marginTop: 8 }}>
                <ChecklistFieldEditor steps={form.steps} onChange={(steps) => setForm({ ...form, steps })} />
              </div>
            )}
          </div>

          {/* Date range */}
          <div style={{ display: 'grid', gridTemplateColumns: isMultiDay ? '1fr 1fr' : '1fr', gap: 12 }}>
            <div className="field">
              <label className="label">{isMultiDay ? 'Data início' : 'Data'}</label>
              <input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </div>
            {isMultiDay && (
              <div className="field">
                <label className="label">Data fim</label>
                <input className="input" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} min={form.date} />
              </div>
            )}
          </div>

          {/* Toggle multi-day */}
          <div className="toggle-row" style={{ paddingTop: 0 }}>
            <div>
              <div className="toggle-label">Evento de múltiplos dias</div>
              <div className="toggle-desc">Dura mais de um dia</div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={isMultiDay}
                onChange={(e) => setForm({ ...form, endDate: e.target.checked ? form.date : '' })}
              />
              <div className="toggle-track" />
            </label>
          </div>

          {/* Times */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div className="field">
              <label className="label">{isMultiDay ? 'Hora início' : 'Início'}</label>
              <input className="input" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            </div>
            <div className="field">
              <label className="label">{isMultiDay ? 'Hora fim' : 'Fim (opcional)'}</label>
              <input className="input" type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {/* Lembrete */}
            <div className="toggle-row">
              <div>
                <div className="toggle-label">Lembrete</div>
                <div className="toggle-desc">Notificação antes do evento</div>
              </div>
              <label className="toggle">
                <input type="checkbox" checked={form.reminder} onChange={(e) => setForm({ ...form, reminder: e.target.checked })} />
                <div className="toggle-track" />
              </label>
            </div>
            {form.reminder && (
              <div className="field" style={{ marginTop: 4, marginBottom: 4 }}>
                <select className="select" value={form.reminderMin} onChange={(e) => setForm({ ...form, reminderMin: Number(e.target.value) })}>
                  {REMINDER_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Evento Importante */}
            <div className="toggle-row" style={{ marginTop: form.reminder ? 6 : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Star
                  size={14}
                  strokeWidth={2}
                  color="var(--warning, #f59e0b)"
                  fill={form.important ? 'var(--warning, #f59e0b)' : 'none'}
                />
                <div>
                  <div className="toggle-label">Evento importante</div>
                  <div className="toggle-desc">Contagem regressiva diária</div>
                </div>
              </div>
              <label className="toggle">
                <input type="checkbox" checked={form.important} onChange={(e) => setForm({ ...form, important: e.target.checked })} />
                <div className="toggle-track" />
              </label>
            </div>
            {form.important && (
              <div className="field" style={{ marginTop: 4 }}>
                <select className="select" value={form.countdownDays} onChange={(e) => setForm({ ...form, countdownDays: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <option key={d} value={d}>{d === 1 ? 'Avisar 1 dia antes' : `Avisar ${d} dias antes`}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {error && <div className="error-msg" style={{ marginTop: 12 }}>{error}</div>}

        <div className="modal-actions">
          {isEdit && (
            confirmDelete ? (
              <>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', flex: 1, alignSelf: 'center' }}>Apagar mesmo?</span>
                <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Não</button>
                <button className="btn btn-danger" onClick={() => del.mutate()} disabled={del.isPending}>Sim</button>
              </>
            ) : (
              <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>Apagar</button>
            )
          )}
          {!confirmDelete && <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>}
          {!confirmDelete && (
            <button className="btn btn-primary" onClick={submit} disabled={upsert.isPending}>
              {upsert.isPending ? 'Salvando…' : 'Salvar'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function EventsScreen() {
  const [modal, setModal] = useState<{ open: boolean; event: Event | null }>({ open: false, event: null });
  const [search, setSearch] = useState('');
  const [showToday, setShowToday] = useState(true);
  const [showUpcoming, setShowUpcoming] = useState(true);
  const [showPast, setShowPast] = useState(false);

  const qc = useQueryClient();
  const [confirmClearPast, setConfirmClearPast] = useState(false);

  const { data: events = [], isLoading } = useQuery<Event[]>({
    queryKey: ['events'],
    // Sem includeDeleted: apagar um evento tira ele desta aba. O histórico do dia não se
    // perde — a ocorrência já passada continua aparecendo na Semana (soft-delete).
    queryFn: () => api('/tasks?type=scheduled'),
  });

  const clearPast = useMutation({
    mutationFn: () => api('/tasks/scheduled/past', { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['week'] });
      setConfirmClearPast(false);
    },
  });

  const today = todayISO();
  const q = search.trim().toLowerCase();
  const filtered = q ? events.filter((e) => e.title.toLowerCase().includes(q)) : events;

  const todayEvents = filtered.filter((e) => {
    if (!e.date) return false;
    if (e.endDate) return e.date <= today && e.endDate >= today;
    return e.date === today;
  }).sort((a, b) => a.startTime.localeCompare(b.startTime));

  const upcoming = filtered.filter((e) => (e.date ?? '') > today)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.startTime.localeCompare(b.startTime));

  const past = filtered.filter((e) =>
    (e.endDate ? e.endDate : e.date ?? '') < today
  ).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));

  function dateRangeLabel(ev: Event) {
    if (ev.endDate) {
      return `${formatShort(ev.date!)} ${ev.startTime} → ${formatShort(ev.endDate)} ${ev.endTime || ''}`.trim();
    }
    return `${ev.startTime}${ev.endTime ? ` – ${ev.endTime}` : ''}`;
  }

  return (
    <>
      <div className="screen-header">
        <div className="row-between">
          <div>
            <div className="screen-title">Eventos</div>
            <div className="screen-subtitle">Compromissos agendados por data</div>
          </div>
          <button
            className="btn btn-primary"
            style={{ gap: 6, paddingLeft: 14, paddingRight: 16, height: 38, fontSize: '0.85rem', flexShrink: 0 }}
            onClick={() => setModal({ open: true, event: null })}
          >
            <Plus size={15} strokeWidth={2.8} />
            Novo
          </button>
        </div>
      </div>

      <div className="screen-body">
        {/* Search */}
        <div className="search-box">
          <Search size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <input
            className="search-input"
            placeholder="Buscar eventos…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isLoading && [0, 1, 2].map((i) => <TaskRowSkeleton key={i} />)}

        {!isLoading && filtered.length === 0 && (
          <div className="empty-state">
            <CalendarDays size={40} strokeWidth={1.2} color="var(--text-muted)" />
            <div className="empty-label">Sem eventos</div>
            <div className="empty-hint">{q ? `Nenhum evento com "${search}"` : 'Agende compromissos que aparecem na semana quando a data chegar.'}</div>
          </div>
        )}

        {todayEvents.length > 0 && (
          <>
            <button className="section-toggle" onClick={() => setShowToday((v) => !v)}>
              <span style={{ color: EVENT_COLOR }}>Hoje</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                {todayEvents.length}
                {showToday ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>
            {showToday && todayEvents.map((ev) => (
              <div key={ev.id} className="task-row" onClick={() => setModal({ open: true, event: ev })} style={{ borderLeft: `3px solid ${EVENT_COLOR}` }}>
                <div className="task-cat-bar" style={{ background: EVENT_COLOR }} />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 40, gap: 1 }}>
                  <span style={{ fontSize: '0.65rem', fontWeight: 700, color: EVENT_COLOR, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {MONTH_NAMES[new Date().getMonth()]}
                  </span>
                  <span style={{ fontSize: '1.2rem', fontWeight: 800, color: EVENT_COLOR, lineHeight: 1 }}>
                    {new Date().getDate()}
                  </span>
                </div>
                <div className="task-info">
                  <div className="task-name">{ev.title}</div>
                  <div className="task-meta">
                    {dateRangeLabel(ev)}
                    {ev.endDate && <ArrowRight size={10} style={{ display: 'inline', marginLeft: 2, verticalAlign: 'middle' }} />}
                    <span style={{ color: EVENT_COLOR, fontWeight: 600, marginLeft: 5 }}>· {ev.endDate ? 'Multi-dia' : 'Hoje'}</span>
                    {ev.steps && ev.steps.length > 0 && (
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: 5 }}>· {ev.steps.length} etapa{ev.steps.length !== 1 ? 's' : ''}</span>
                    )}
                  </div>
                </div>
                {ev.reminder && <Bell size={14} strokeWidth={1.8} color={EVENT_COLOR} />}
              </div>
            ))}
          </>
        )}

        {upcoming.length > 0 && (
          <>
            {todayEvents.length > 0 && <div className="divider" />}
            <button className="section-toggle" onClick={() => setShowUpcoming((v) => !v)}>
              <span>Próximos</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                {upcoming.length}
                {showUpcoming ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>
            {showUpcoming && upcoming.map((ev) => (
              <div key={ev.id} className="task-row" onClick={() => setModal({ open: true, event: ev })}>
                <div className="task-cat-bar" style={{ background: EVENT_COLOR }} />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 40, gap: 1 }}>
                  <span style={{ fontSize: '0.65rem', fontWeight: 700, color: EVENT_COLOR, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {ev.date ? MONTH_NAMES[new Date(ev.date + 'T12:00:00').getMonth()] : ''}
                  </span>
                  <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
                    {ev.date ? new Date(ev.date + 'T12:00:00').getDate() : '?'}
                  </span>
                </div>
                <div className="task-info">
                  <div className="task-name">{ev.title}</div>
                  <div className="task-meta">
                    {dateRangeLabel(ev)}
                    <span style={{ color: EVENT_COLOR, fontWeight: 600, marginLeft: 5 }}>· {ev.endDate ? 'Multi-dia' : 'Evento'}</span>
                    {ev.steps && ev.steps.length > 0 && (
                      <span style={{ color: 'var(--text-muted)', fontWeight: 500, marginLeft: 5 }}>· {ev.steps.length} etapa{ev.steps.length !== 1 ? 's' : ''}</span>
                    )}
                  </div>
                </div>
                {ev.reminder && <Bell size={14} strokeWidth={1.8} color="var(--text-muted)" />}
              </div>
            ))}
          </>
        )}

        {past.length > 0 && (
          <>
            <div className="divider" />
            <button className="section-toggle" onClick={() => setShowPast((v) => !v)}>
              <span style={{ color: 'var(--text-muted)' }}>Passados</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                {past.length}
                {showPast ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </span>
            </button>
            {showPast && (
              confirmClearPast ? (
                <div className="task-row" style={{ gap: 8, flexWrap: 'wrap', rowGap: 6 }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', flex: '1 1 160px' }}>
                    Apagar {past.length === 1 ? 'o evento passado' : `os ${past.length} eventos passados`}? Eles continuam no dia deles na Semana.
                  </span>
                  <button className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: '0.8rem' }} onClick={() => setConfirmClearPast(false)}>Não</button>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                    onClick={() => clearPast.mutate()}
                    disabled={clearPast.isPending}
                  >
                    {clearPast.isPending ? 'Apagando…' : 'Apagar todos'}
                  </button>
                </div>
              ) : (
                <button
                  className="btn btn-ghost"
                  style={{ gap: 6, padding: '4px 10px', fontSize: '0.8rem', alignSelf: 'flex-start', marginBottom: 4 }}
                  onClick={() => setConfirmClearPast(true)}
                >
                  <Trash2 size={13} strokeWidth={1.8} />
                  Apagar todos
                </button>
              )
            )}
            {showPast && past.map((ev) => (
              <div key={ev.id} className="task-row done" onClick={() => setModal({ open: true, event: ev })}>
                <div className="task-cat-bar" style={{ background: EVENT_COLOR, opacity: 0.4 }} />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 40, gap: 1 }}>
                  <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {ev.date ? MONTH_NAMES[new Date(ev.date + 'T12:00:00').getMonth()] : ''}
                  </span>
                  <span style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-muted)', lineHeight: 1 }}>
                    {ev.date ? new Date(ev.date + 'T12:00:00').getDate() : '?'}
                  </span>
                </div>
                <div className="task-info">
                  <div className="task-name done">{ev.title}</div>
                  <div className="task-meta">
                    {ev.date ? formatDate(ev.date) : ''}{ev.endDate ? ` → ${formatDate(ev.endDate)}` : ''} · {ev.startTime}
                    <span style={{ color: EVENT_COLOR, fontWeight: 600, marginLeft: 5, opacity: 0.6 }}>
                      · Evento
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {modal.open && <EventModal event={modal.event} onClose={() => setModal({ open: false, event: null })} />}
      <AppNav />
    </>
  );
}
