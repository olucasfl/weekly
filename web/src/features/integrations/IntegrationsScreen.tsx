/**
 * Integrações — tela própria.
 *
 * Isto morava dentro do Perfil, como um cartão gigante: quatro blocos abertos,
 * cada um com um parágrafo de explicação sempre à mostra. A tela de Perfil, que
 * é onde se troca a senha e o tema, tinha mais texto de integração do que de
 * conta. E quem entrava lá para mudar o tema levava um muro de coisa que não
 * tinha pedido.
 *
 * Agora é uma linha no Perfil e esta tela. Aqui cada integração é uma linha
 * fechada — ícone, nome, uma frase, e se está ligada. O parágrafo inteiro só
 * aparece quando você abre. O texto continua todo lá, porque ligar uma coisa
 * que publica a sua agenda exige saber o que vai acontecer; ele só não fica
 * gritando com quem passou para fazer outra coisa.
 */
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppNav } from '../../components/AppNav';
import { IntegrationsSection } from './IntegrationsSection';

export function IntegrationsScreen() {
  const navigate = useNavigate();

  return (
    <>
      <AppNav />

      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">Perfil · Integrações</div>
            <h1 className="screen-head__title">Integrações</h1>
          </div>
          <div className="screen-head__actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Voltar ao perfil"
              onClick={() => navigate('/perfil')}
            >
              <ChevronLeft size={18} />
            </button>
          </div>
        </header>

        <IntegrationsSection />
      </main>
    </>
  );
}
