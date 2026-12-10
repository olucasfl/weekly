/**
 * Troca de versão do PWA.
 *
 * O BUG QUE ISTO CONSERTA
 *
 * `vite-plugin-pwa` com `strategies: 'injectManifest'` gera um `registerSW.js`
 * que faz UMA coisa: `navigator.serviceWorker.register('/sw.js')`. Não trata
 * atualização, não manda `SKIP_WAITING`, não chama `update()`. O `registerType:
 * 'autoUpdate'` do config não muda isso — com `injectManifest` o ciclo de vida é
 * nosso, e ninguém o estava escrevendo.
 *
 * Resultado: a versão nova baixava, instalava, ia para `waiting` e ficava lá.
 * `controllerchange` nunca disparava, então o `reloadWhenIdle` do `main.tsx`
 * nunca rodava. Num app instalado na tela inicial, que não se fecha de verdade,
 * isso é "o app nunca atualiza" — por semanas.
 *
 * O QUE FAZ AGORA
 *
 * Avisa a pessoa e deixa ela decidir. Ninguém é arrancado do que está fazendo, e
 * nada troca em silêncio: quem está com um formulário pela metade atualiza
 * quando quiser. Ao aplicar, o cache de dados da API vai junto — era ele que
 * fazia tela nova aparecer com número velho.
 *
 * O que isto NÃO conserta: a splash do iOS. Ela não está em cache nenhum que o
 * app possa apagar — o iOS guarda a imagem junto com o ícone na tela inicial,
 * quando você instala. Só reinstalando o atalho.
 */

type Ouvinte = (pronta: boolean) => void;

let registro: ServiceWorkerRegistration | null = null;
let ouvinte: Ouvinte | null = null;
let recarregando = false;

/** Há uma versão nova instalada, esperando para entrar? */
function prontaPara(reg: ServiceWorkerRegistration): boolean {
  /*
   * `reg.active`, e não `navigator.serviceWorker.controller`.
   *
   * Os dois distinguem "versão nova esperando" de "primeira instalação" — numa
   * instalação limpa não há worker ativo, então o novo assume na hora e
   * `waiting` nunca fica preenchido. Mas o `controller` é nulo também quando a
   * PÁGINA não está sob controle do worker: recarga forçada, primeira
   * navegação depois do registro, e alguns casos de PWA recém-aberto no iOS.
   * Nesses, havia versão esperando e a barra não aparecia.
   */
  return Boolean(reg.waiting && reg.active);
}

function avisar() {
  if (registro && ouvinte) ouvinte(prontaPara(registro));
}

/** Chamado pela UI para saber quando aparecer. Devolve como se desinscrever. */
export function onUpdateReady(fn: Ouvinte): () => void {
  ouvinte = fn;
  avisar();
  return () => { if (ouvinte === fn) ouvinte = null; };
}

/**
 * Aplica a versão nova: apaga o cache de dados, manda o worker em espera assumir
 * e recarrega NO LUGAR — mesma URL, mesma sessão. `localStorage` não é tocado,
 * então ninguém é deslogado.
 */
export async function applyUpdate(): Promise<void> {
  if (recarregando) return;
  recarregando = true;

  // Só o cache de dados. O precache novo é o que faz o app abrir offline; apagar
  // tudo deixaria a pessoa na mão no primeiro voo.
  try {
    if ('caches' in window) await caches.delete('api-cache');
  } catch { /* cache é otimização: falhar aqui não impede atualizar */ }

  const esperando = registro?.waiting;
  if (!esperando) { window.location.reload(); return; }

  // Se o `controllerchange` não vier (worker travado, navegador exótico), ainda
  // assim recarrega. Sem isto o botão fica girando para sempre.
  const planoourB = window.setTimeout(() => window.location.reload(), 3000);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.clearTimeout(planoourB);
    window.location.reload();
  }, { once: true });

  esperando.postMessage({ type: 'SKIP_WAITING' });
}

/** Registra o worker e passa a vigiar versões novas. */
export function watchForUpdates(): void {
  if (!('serviceWorker' in navigator)) return;

  /*
   * `updateViaCache: 'none'`: o navegador NÃO pode servir o `/sw.js` do cache
   * HTTP ao procurar versão nova. Sem isso, um `Cache-Control` generoso na
   * hospedagem faz `update()` reler a mesma cópia velha e concluir que nada
   * mudou — o app fica numa versão antiga sem nunca dar sinal.
   */
  void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((reg) => {
    registro = reg;
    avisar();

    reg.addEventListener('updatefound', () => {
      const novo = reg.installing;
      if (!novo) return;
      novo.addEventListener('statechange', () => {
        if (novo.state === 'installed') avisar();
      });
    });

    // Worker que já estava esperando quando o app abriu: nenhum evento vai cair
    // por ele, então pergunta-se de novo no quadro seguinte, já com a UI montada.
    reg.waiting?.addEventListener('statechange', avisar);
    window.setTimeout(avisar, 0);

    /*
     * Um PWA na tela inicial quase nunca faz um load completo: fica suspenso e
     * volta. Sem procurar na volta, a checagem só aconteceria no dia em que o
     * iOS resolvesse matar o processo. Por isso: ao voltar para a frente, e de
     * hora em hora para quem deixa aberto o dia inteiro.
     */
    /*
     * `avisar()` depois do `update()`, e não só no `updatefound`.
     *
     * O evento só dispara quando um worker COMEÇA a instalar agora. Se a
     * versão nova já tinha instalado numa sessão anterior e ficou em `waiting`,
     * nenhum evento cai mais — e um PWA é justamente o que o sistema mata e
     * reabre o tempo todo, enquanto uma aba de navegador fica aberta e pega o
     * evento ao vivo. Era por isso que a barra aparecia no site e não no app.
     */
    const procurar = () => { void reg.update().then(avisar).catch(() => {}); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') procurar();
    });
    window.setInterval(procurar, 60 * 60 * 1000);
  }).catch(() => {
    // Sem service worker o app funciona — perde offline e push, não a tela.
  });
}
