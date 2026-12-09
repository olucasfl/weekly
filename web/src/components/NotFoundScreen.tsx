/**
 * N2: a rota que não existe.
 *
 * Antes não havia `<Route path="*">`: digitar `/semanaa` ou abrir um link velho dava
 * **tela branca**, sem nada no console. Agora diz o que aconteceu e oferece a saída.
 */
import { Link, useLocation } from 'react-router-dom';
import { WeekRingLockup } from './WeekRing';

export function NotFoundScreen() {
  const { pathname } = useLocation();

  return (
    <main className="shell__main centered">
      <div className="stack-lg" style={{ textAlign: 'center', maxWidth: '36ch' }}>
        <WeekRingLockup size={34} />
        <h1 className="screen-head__title">Esta página não existe</h1>
        <p className="meta dim">
          Não encontrei nada em <code>{pathname}</code>. Pode ser um link antigo —
          as abas Rotinas e Eventos viraram Agenda.
        </p>
        <Link className="btn btn--primary" to="/">Ir para a Semana</Link>
      </div>
    </main>
  );
}
