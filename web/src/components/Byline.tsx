/**
 * Quem criou aparece SEMPRE no cartão (inicial na cor da agenda + nome). O resto — quem concluiu,
 * nome completo — fica atrás de um toque, para o cartão não virar uma fileira de selos.
 */
import { useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';

type Pessoa = { id: string; name: string | null; isMe?: boolean } | null | undefined;

export function AuthorInfo({ createdBy, doneBy, done, color }: {
  createdBy: Pessoa; doneBy?: Pessoa; done?: boolean; color?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!createdBy?.name) return null;
  const quem = (p: Pessoa) => (p?.isMe || (p && p.id === createdBy.id && createdBy.isMe) ? 'você' : p?.name ?? '');
  const feito = done && doneBy?.name ? doneBy : null;
  return (
    <>
      <button
        type="button"
        className="author" style={{ '--ag': color } as CSSProperties}
        aria-expanded={open} aria-label={`Criado por ${quem(createdBy)}. Toque para ver mais`}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
      >
        <span className="author__avatar" aria-hidden>{createdBy.name.trim().charAt(0).toUpperCase()}</span>
        <span className="author__name">{createdBy.isMe ? 'você' : createdBy.name.split(' ')[0]}</span>
        {feito && <Check size={12} strokeWidth={3} className="author__done" aria-hidden />}
      </button>
      {open && (
        <span className="author-detail" style={{ '--ag': color } as CSSProperties}>
          <span><span className="author-detail__k">Criado por</span> <strong>{createdBy.isMe ? `você (${createdBy.name})` : createdBy.name}</strong></span>
          {feito && (
            <span><span className="author-detail__k">Feito por</span> <strong>{feito.id === createdBy.id && createdBy.isMe ? 'você' : feito.name}</strong></span>
          )}
        </span>
      )}
    </>
  );
}
