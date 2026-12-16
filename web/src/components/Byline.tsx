/**
 * Quem criou aparece SEMPRE no cartão: inicial na cor da agenda, mais o nome quando não sou eu (nos meus,
 * só a inicial: "você" não informa nada). Quem concluiu, nome completo e tipo ficam atrás de um toque.
 */
import { useState, type CSSProperties } from 'react';
import { Check } from 'lucide-react';

type Pessoa = { id: string; name: string | null; isMe?: boolean } | null | undefined;

export function AuthorInfo({ createdBy, doneBy, done, color, kind }: {
  createdBy: Pessoa; doneBy?: Pessoa; done?: boolean; color?: string; kind?: string;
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
        {!createdBy.isMe && <span className="author__name">{createdBy.name.split(' ')[0]}</span>}
        {feito && <Check size={12} strokeWidth={3} className="author__done" aria-hidden />}
      </button>
      {open && (
        <span className="author-detail" style={{ '--ag': color } as CSSProperties}>
          <span><span className="author-detail__k">Criado por</span> <strong>{createdBy.isMe ? `você (${createdBy.name})` : createdBy.name}</strong></span>
          {kind && <span><span className="author-detail__k">Tipo</span> <strong>{kind}</strong></span>}
          {feito && (
            <span><span className="author-detail__k">Feito por</span> <strong>{feito.id === createdBy.id && createdBy.isMe ? 'você' : feito.name}</strong></span>
          )}
        </span>
      )}
    </>
  );
}
