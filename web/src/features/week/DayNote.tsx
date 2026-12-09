/**
 * A anotação livre do dia.
 *
 * Salva sozinha 800ms depois da última tecla e diz quando salvou — sem botão
 * "Salvar", porque um campo de rascunho com botão só produz texto perdido.
 */
import { useEffect, useRef, useState } from 'react';
import { Textarea } from '../../components/ui';
import { useNote, useSaveNote } from '../../lib/hooks';

export function DayNote({ date }: { date: string }) {
  const { data } = useNote(date);
  const save = useSaveNote(date);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setText(data?.content ?? ''); setSaved(false); }, [data?.content, date]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function onChange(v: string) {
    setText(v);
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      save.mutate(v, { onSuccess: () => setSaved(true) });
    }, 800);
  }

  return (
    <section className="note">
      <div className="section-head">
        <h2 className="section-head__title">Anotação</h2>
        <span className="meta dim" aria-live="polite">
          {save.isPending ? 'salvando…' : saved ? 'salvo' : ''}
        </span>
      </div>
      <Textarea
        rows={3}
        value={text}
        placeholder="O que mais aconteceu neste dia…"
        aria-label={`Anotação de ${date}`}
        onChange={(e) => onChange(e.target.value)}
      />
    </section>
  );
}
