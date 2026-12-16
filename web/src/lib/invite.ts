/**
 * O convite que está "no meio do caminho".
 *
 * Quem abre o link sem conta passa por cadastro, e-mail de confirmação (outra aba, às
 * vezes outro aparelho de navegador) e login. O estado do React não sobrevive a isso;
 * o `localStorage` sim. Guardamos o código ao abrir o link e o consumimos depois do
 * login, que leva direto para a agenda.
 */
const KEY = 'weekly-pending-invite';

export const pendingInvite = {
  get: (): string | null => {
    try { return localStorage.getItem(KEY); } catch { return null; }
  },
  set: (code: string) => {
    try { localStorage.setItem(KEY, code); } catch { /* modo privado: segue sem */ }
  },
  clear: () => {
    try { localStorage.removeItem(KEY); } catch { /* idem */ }
  },
};
