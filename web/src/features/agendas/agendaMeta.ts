import type { AgendaRole } from '../../lib/types';

export const ROLE_LABEL: Record<AgendaRole, string> = {
  VIEW: 'Ver',
  PARTICIPATE: 'Participar',
  EDIT_ALL: 'Editar tudo',
  ADMIN: 'Admin',
};

export const ROLE_HINT: Record<AgendaRole, string> = {
  VIEW: 'Só vê os compromissos. Não marca, não cria.',
  PARTICIPATE: 'Marca como feito, cria e edita o que ela mesma criou.',
  EDIT_ALL: 'Edita e apaga tudo da agenda.',
  ADMIN: 'Tudo isso, mais pessoas, convite, apagar a agenda e a Atividade.',
};

export const ROLE_ORDER: AgendaRole[] = ['VIEW', 'PARTICIPATE', 'EDIT_ALL', 'ADMIN'];

export function inviteUrl(code: string) {
  return `${window.location.origin}/convite/${code}`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
