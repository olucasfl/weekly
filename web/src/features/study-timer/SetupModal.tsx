/**
 * Criar ou editar a sessão de estudos — na folha de baixo do app.
 *
 * Era um modal próprio com estilo escrito em linha (botões de + e − de 32px com
 * borda cinza, datas sem rótulo acessível). Agora usa a mesma `Sheet`, `Field`
 * e `Button` do resto: o botão de salvar fica no rodapé fixo, sempre à vista, e
 * o resumo "início → término" mostra o que vai acontecer antes de confirmar.
 */
import { useState } from 'react';
import { GraduationCap, Minus, Plus } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { localISO } from '../../lib/date';
import { Sheet } from '../../components/Sheet';
import { Button, Field, IconButton, Input } from '../../components/ui';
import { fmtDuration } from './format';

type ExistingSession = { startAt: string; totalCycles: number; cycleMinutes: number };

const TEMPLATES = [
  { key: 'enem1', label: 'ENEM Dia 1', hint: 'Linguagens, Humanas e Redação · 5h30', cycles: 11, time: '13:30' },
  { key: 'enem2', label: 'ENEM Dia 2', hint: 'Natureza e Matemática · 5h', cycles: 10, time: '13:30' },
] as const;

function timeHHMM(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function SetupModal({ onClose, session = null }: { onClose: () => void; session?: ExistingSession | null }) {
  const qc = useQueryClient();
  const isEditing = !!session;
  const cycleMinutes = session?.cycleMinutes ?? 30;

  const [date, setDate] = useState(() => session ? localISO(new Date(session.startAt)) : localISO());
  const [time, setTime] = useState(() => session ? timeHHMM(new Date(session.startAt)) : timeHHMM(new Date()));
  const [cycles, setCycles] = useState(session?.totalCycles ?? 4);
  const [error, setError] = useState('');

  const totalMinutes = cycles * cycleMinutes;

  const start = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{2}:\d{2}$/.test(time)
    ? new Date(`${date}T${time}:00`)
    : null;
  const end = start ? new Date(start.getTime() + totalMinutes * 60_000) : null;

  const saveMutation = useMutation({
    mutationFn: () => {
      const startAt = new Date(`${date}T${time}:00`).toISOString();
      return api('/study-timer/session', {
        method: isEditing ? 'PATCH' : 'POST',
        body: JSON.stringify({ startAt, totalCycles: cycles, cycleMinutes }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-timer-session'] });
      onClose();
    },
    onError: (e) => setError(e instanceof Error ? e.message : `Não deu para ${isEditing ? 'salvar' : 'criar'} a sessão.`),
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={isEditing ? 'Editar sessão' : 'Nova sessão'}
      footer={(
        <div className="row" style={{ gap: 'var(--sp-3)' }}>
          <Button variant="ghost" onClick={onClose} disabled={saveMutation.isPending}>Cancelar</Button>
          <Button variant="primary" className="grow" loading={saveMutation.isPending}
                  disabled={!start} onClick={() => { setError(''); saveMutation.mutate(); }}>
            {isEditing ? 'Salvar' : 'Criar sessão'}
          </Button>
        </div>
      )}
    >
      <fieldset className="timer-setup" disabled={saveMutation.isPending}>
        <div>
          <div className="timer-section-title">Modelos rápidos</div>
          <div className="timer-templates">
            {TEMPLATES.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => { setCycles(t.cycles); setTime(t.time); }}
                className="timer-template-btn"
              >
                <GraduationCap size={16} strokeWidth={2} aria-hidden />
                <span className="timer-template-label">{t.label}</span>
                <span className="timer-template-hint">{t.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="timer-setup__pair">
          <Field label="Data">
            {({ id }) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
          </Field>
          <Field label="Início">
            {({ id }) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}
          </Field>
        </div>

        <div className="timer-stepper">
          <div>
            <div className="timer-stepper__label">Ciclos</div>
            <div className="timer-stepper__hint">{cycleMinutes} min cada · {fmtDuration(totalMinutes)} no total</div>
          </div>
          <div className="timer-stepper__controls">
            <IconButton label="Menos um ciclo" disabled={cycles <= 1}
                        onClick={() => setCycles((c) => Math.max(1, c - 1))}>
              <Minus size={18} />
            </IconButton>
            <span className="timer-stepper__value tnum" aria-live="polite">{cycles}</span>
            <IconButton label="Mais um ciclo" disabled={cycles >= 48}
                        onClick={() => setCycles((c) => Math.min(48, c + 1))}>
              <Plus size={18} />
            </IconButton>
          </div>
        </div>

        {start && end && (
          <div className="timer-summary">
            <div>
              <div className="timer-summary__label">Início</div>
              <div className="timer-summary__value tnum">{timeHHMM(start)}</div>
            </div>
            <span className="timer-summary__arrow" aria-hidden>→</span>
            <div>
              <div className="timer-summary__label">Término</div>
              <div className="timer-summary__value timer-summary__value--accent tnum">{timeHHMM(end)}</div>
            </div>
          </div>
        )}
      </fieldset>

      {error && <p className="field-error" role="alert">{error}</p>}
    </Sheet>
  );
}
