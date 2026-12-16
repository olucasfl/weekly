/** "criado por" / "feito por": selo com a inicial na cor da agenda. Usado no cartão da Semana e da Agenda. */
import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';

export function CreatedBy({ name, color }: { name: string; color?: string }) {
  return (
    <span className="byline item__meta--full" style={{ '--ag': color } as CSSProperties} title={`Criado por ${name}`}>
      <span className="byline__avatar" aria-hidden>{name.trim().charAt(0).toUpperCase()}</span>
      <span className="byline__text"><span className="byline__label">criado por</span> <strong>{name.split(' ')[0]}</strong></span>
    </span>
  );
}

export function DoneBy({ name }: { name: string }) {
  return (
    <span className="byline byline--done item__meta--full" title={`Concluído por ${name}`}>
      <Check size={12} strokeWidth={3} aria-hidden />
      <span className="byline__text"><span className="byline__label">feito por</span> <strong>{name.split(' ')[0]}</strong></span>
    </span>
  );
}
