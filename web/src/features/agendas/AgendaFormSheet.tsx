import { useState } from 'react';
import { Sheet } from '../../components/Sheet';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { CATEGORY_COLORS } from '../../lib/constants';

export type AgendaDraft = { name: string; color: string; description: string };

/** Criar e editar agenda: o mesmo formulário, na mesma folha. */
export function AgendaFormSheet({ title, initial, submitLabel, busy, onSubmit, onClose }: {
  title: string;
  initial?: Partial<AgendaDraft>;
  submitLabel: string;
  busy: boolean;
  onSubmit: (draft: AgendaDraft) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? CATEGORY_COLORS[1]);
  const [description, setDescription] = useState(initial?.description ?? '');

  const ok = name.trim().length > 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" className="grow" disabled={!ok} loading={busy}
                  onClick={() => onSubmit({ name: name.trim(), color, description: description.trim() })}>
            {submitLabel}
          </Button>
        </>
      )}
    >
      <div className="stack-lg">
        <Field label="Nome">
          {({ id }) => (
            <Input id={id} autoFocus value={name} maxLength={60} placeholder="Equipe da igreja"
                   onChange={(e) => setName(e.target.value)} />
          )}
        </Field>

        <div className="col" style={{ gap: 'var(--sp-3)' }}>
          <span className="form-label">Cor</span>
          <div className="catpick__cores">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`catpick__cor${c === color ? ' is-on' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Cor ${c}`}
                aria-pressed={c === color}
              />
            ))}
          </div>
        </div>

        <Field label="Descrição (opcional)">
          {({ id }) => (
            <Textarea id={id} rows={2} maxLength={300} value={description}
                      placeholder="Para que serve esta agenda?"
                      onChange={(e) => setDescription(e.target.value)} />
          )}
        </Field>
      </div>
    </Sheet>
  );
}
