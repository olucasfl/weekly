/**
 * "Tem versão nova" — com botão, porque antes não havia aviso nenhum.
 *
 * A troca era para acontecer sozinha e não acontecia (ver `lib/updates.ts`): a
 * versão nova ficava parada em `waiting` e o app seguia velho. Agora aparece
 * aqui, e quem decide é a pessoa.
 *
 * Por que não um modal que tranca a tela: a pessoa pode estar no meio de um
 * formulário, e atualizar recarrega a página. Uma barra fixa não deixa escapar e
 * não interrompe — ela atualiza no segundo em que puder.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { applyUpdate, onUpdateReady } from '../lib/updates';
import { tap } from '../lib/motion';

export function UpdateBanner() {
  const [pronta, setPronta] = useState(false);
  const [aplicando, setAplicando] = useState(false);

  const barra = useRef<HTMLDivElement>(null);

  useEffect(() => onUpdateReady(setPronta), []);

  /*
   * A barra é `fixed`, então ela ficava POR CIMA do título da tela — o print
   * do primeiro teste mostrava "Quinta" cortado pela metade. Empurra o corpo
   * pela altura real dela, que varia com a safe-area do aparelho.
   */
  useLayoutEffect(() => {
    if (!pronta) { document.body.style.paddingTop = ''; return; }
    const medir = () => {
      const h = barra.current?.offsetHeight ?? 0;
      document.body.style.paddingTop = h ? `${h}px` : '';
    };
    medir();
    window.addEventListener('resize', medir);
    return () => {
      window.removeEventListener('resize', medir);
      document.body.style.paddingTop = '';
    };
  }, [pronta]);

  if (!pronta) return null;

  return (
    <div className="update-bar" ref={barra} role="status" aria-live="polite">
      <RefreshCw size={16} className={aplicando ? 'update-bar__spin' : undefined} aria-hidden />
      <span className="update-bar__text">
        {aplicando ? 'Atualizando…' : 'Tem uma versão nova do Weekly.'}
      </span>
      <button
        type="button"
        className="update-bar__action"
        disabled={aplicando}
        onClick={() => { tap(); setAplicando(true); void applyUpdate(); }}
      >
        Atualizar
      </button>
    </div>
  );
}
