/**
 * O que aparece enquanto o pedaço da tela baixa.
 *
 * Era `fallback={null}`, com o argumento de que a troca é de milissegundos e um
 * spinner piscando é pior do que nada. Vale num bundle local; no celular, com a
 * rede do mundo real, o que se vê é a tela TRAVAR e depois o conteúdo surgir de
 * uma vez — foi exatamente a queixa.
 *
 * Então nenhum dos dois extremos: espera 140ms antes de desenhar. Pedaço que já
 * está em cache resolve antes disso e nada pisca; pedaço que demora mostra que o
 * app está vivo, em vez de parecer engasgado.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppNav } from './AppNav';
import { Skeleton } from './ui';

export function ScreenFallback() {
  const [mostrar, setMostrar] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const t = window.setTimeout(() => setMostrar(true), 140);
    return () => window.clearTimeout(t);
  }, []);

  if (!mostrar) return null;

  /*
   * A NAVEGAÇÃO VEM JUNTO, e é a parte que mais importa aqui.
   *
   * Cada tela desenha a própria `AppNav`. Enquanto o pedaço da tela nova
   * baixava, o Suspense trocava a árvore INTEIRA pelo fallback — e a barra
   * sumia e voltava a cada toque. Era essa a "travada": não o conteúdo
   * demorando, e sim a moldura do app piscando embaixo do dedo.
   */
  return (
    <>
      <AppNav onCreate={() => navigate('/novo')} />
    <main className="shell__main" aria-busy="true" aria-live="polite">
      <div className="screen-load">
        <span className="sr-only">Carregando</span>
        <Skeleton h={14} w="38%" r={7} />
        <Skeleton h={38} w="62%" r={10} />
        <div className="screen-load__rows">
          {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} h={72} r={13} />)}
        </div>
      </div>
    </main>
    </>
  );
}
