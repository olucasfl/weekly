/**
 * Escolher categoria — um botão que abre, em vez de todas as pílulas na tela.
 *
 * Antes, Semana e formulário desenhavam a lista inteira de categorias inline.
 * Com cinco, cabe; com cinquenta, a faixa de pílulas empurra o conteúdo da tela
 * para baixo e vira o elemento mais pesado da página — sendo que na maior parte
 * do tempo ninguém está filtrando nada.
 *
 * O mesmo componente serve os dois lugares porque o gesto é o mesmo. Muda só o
 * que significa "nada selecionado": na Semana é "Tudo" (não filtrar), no
 * formulário é "Nenhuma" (item sem categoria).
 *
 * Criar categoria aqui dentro resolve o beco sem saída de antes: quem estava
 * cadastrando um item e queria uma categoria nova tinha de abandonar o
 * formulário, ir até a Agenda, criar, e voltar a digitar tudo de novo.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { Button } from './ui';
import { useCategories, useSaveCategory } from '../lib/hooks';
import { CATEGORY_COLORS } from '../lib/constants';
import type { Category } from '../lib/types';

const COM_BUSCA = 8;

export function CategoryPicker({ value, onChange, variant, onError }: {
  /** `null` = sem categoria ("Tudo" no filtro, "Nenhuma" no formulário). */
  value: string | null;
  onChange: (id: string | null) => void;
  variant: 'filter' | 'pick';
  onError: (msg: string) => void;
}) {
  const { data: categories = [] } = useCategories();
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [criando, setCriando] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const rotuloVazio = variant === 'filter' ? 'Tudo' : 'Nenhuma';
  const atual = categories.find((c) => c.id === value) ?? null;

  // Fechar clicando fora e no Escape: sem isso o painel fica preso aberto, que
  // é pior do que a faixa de pílulas que ele veio substituir.
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (caixa.current?.contains(alvo) || painel.current?.contains(alvo)) return;
      fechar();
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  /*
   * O painel vive num portal, preso ao `body`.
   *
   * Dentro do formulário ele nasce dentro de `.sheet__body`, que rola e por
   * isso tem `overflow: auto` — e um `overflow` diferente de `visible` RECORTA
   * qualquer filho absoluto. O painel existia no DOM e não aparecia na tela.
   *
   * Preso ao body, a posição passa a ser calculada: embaixo do gatilho quando
   * cabe, em cima quando não cabe. Sem isso ele vazava 85px abaixo da janela no
   * formulário, que é onde o gatilho fica mais para o fim da folha.
   */
  useLayoutEffect(() => {
    if (!aberto) { setPos(null); return; }
    const medir = () => {
      const g = gatilho.current?.getBoundingClientRect();
      if (!g) return;
      const alturaPainel = painel.current?.offsetHeight ?? 260;
      const cabeEmbaixo = g.bottom + 6 + alturaPainel <= window.innerHeight - 8;
      setPos({
        top: cabeEmbaixo ? g.bottom + 6 : Math.max(8, g.top - 6 - alturaPainel),
        left: Math.min(g.left, window.innerWidth - Math.max(240, g.width) - 8),
        width: Math.max(240, g.width),
      });
    };
    medir();
    // `capture` para pegar a rolagem de QUALQUER ancestral, inclusive a folha.
    window.addEventListener('scroll', medir, true);
    window.addEventListener('resize', medir);
    return () => {
      window.removeEventListener('scroll', medir, true);
      window.removeEventListener('resize', medir);
    };
  }, [aberto, criando]);

  function fechar() {
    setAberto(false);
    setBusca('');
    setCriando(false);
  }

  const filtradas = busca.trim()
    ? categories.filter((c) => c.name.toLowerCase().includes(busca.trim().toLowerCase()))
    : categories;

  return (
    <div className="catpick" ref={caixa}>
      <button
        type="button"
        ref={gatilho}
        className={`catpick__trigger${atual ? ' is-set' : ''}`}
        onClick={() => (aberto ? fechar() : setAberto(true))}
        aria-expanded={aberto}
        aria-haspopup="true"
      >
        {atual
          ? <><span className="catpick__dot" style={{ background: atual.color }} aria-hidden />{atual.name}</>
          : <>{variant === 'filter' ? 'Filtrar' : rotuloVazio}</>}
        <ChevronDown size={15} aria-hidden />
      </button>

      {aberto && createPortal(
        <div
          ref={painel}
          className="catpick__panel"
          role="dialog"
          aria-label="Categorias"
          style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: 'hidden' }}
        >
          {categories.length >= COM_BUSCA && (
            <div className="catpick__search">
              <Search size={15} aria-hidden />
              <input
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar"
                aria-label="Buscar categoria"
              />
            </div>
          )}

          <ul className="catpick__list">
            <li>
              <button type="button" className="catpick__opt"
                      onClick={() => { onChange(null); fechar(); }}>
                <span className="catpick__dot catpick__dot--none" aria-hidden />
                {rotuloVazio}
                {value === null && <Check size={15} className="catpick__check" aria-hidden />}
              </button>
            </li>
            {filtradas.map((c) => (
              <li key={c.id}>
                <button type="button" className="catpick__opt"
                        onClick={() => { onChange(c.id); fechar(); }}>
                  <span className="catpick__dot" style={{ background: c.color }} aria-hidden />
                  {c.name}
                  {value === c.id && <Check size={15} className="catpick__check" aria-hidden />}
                </button>
              </li>
            ))}
            {filtradas.length === 0 && (
              <li className="catpick__vazio">Nenhuma com esse nome.</li>
            )}
          </ul>

          {criando
            ? <NovaCategoria
                nomeInicial={busca}
                onError={onError}
                onPronto={(id) => { if (id) onChange(id); fechar(); }}
                onCancelar={() => setCriando(false)}
              />
            : (
              <button type="button" className="catpick__nova" onClick={() => setCriando(true)}>
                <Plus size={15} aria-hidden /> Nova categoria
              </button>
            )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** O formulário de criar, embutido no painel. Nome + uma cor da paleta. */
function NovaCategoria({ nomeInicial, onPronto, onCancelar, onError }: {
  nomeInicial: string;
  onPronto: (id: string | null) => void;
  onCancelar: () => void;
  onError: (msg: string) => void;
}) {
  const [nome, setNome] = useState(nomeInicial);
  const [cor, setCor] = useState(CATEGORY_COLORS[0]);
  const salvar = useSaveCategory(onError);

  async function criar() {
    const limpo = nome.trim();
    if (!limpo) return;
    // `mutateAsync` em vez de `mutate` porque precisamos do id que voltou para
    // já deixar a categoria nova selecionada — criar e não selecionar obrigaria
    // a pessoa a abrir o painel outra vez.
    const nova = await salvar.mutateAsync({ name: limpo, color: cor }) as Category | undefined;
    // Se a resposta vier sem id, fecha assim mesmo: a categoria FOI criada (a
    // lista já foi invalidada), e deixar o painel parado sem dizer nada é o
    // mesmo tipo de silêncio que a tela em branco. Só não dá para pré-
    // selecionar o que não se sabe identificar.
    onPronto(nova?.id ?? null);
  }

  return (
    <div className="catpick__nova-form">
      <input
        autoFocus
        className="catpick__nova-nome"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void criar(); } }}
        placeholder="Nome da categoria"
        aria-label="Nome da categoria"
      />
      <div className="catpick__cores">
        {CATEGORY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`catpick__cor${c === cor ? ' is-on' : ''}`}
            style={{ background: c }}
            onClick={() => setCor(c)}
            aria-label={`Cor ${c}`}
            aria-pressed={c === cor}
          />
        ))}
      </div>
      <div className="catpick__nova-acoes">
        <Button size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
        <Button size="sm" disabled={!nome.trim() || salvar.isPending} onClick={() => void criar()}>
          {salvar.isPending ? 'Criando…' : 'Criar'}
        </Button>
      </div>
    </div>
  );
}
