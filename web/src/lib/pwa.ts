/**
 * O app está rodando instalado na tela inicial, ou numa aba de navegador?
 *
 * Morava em `components/SplashScreen.tsx`, que foi apagado quando a splash
 * animada saiu (o iOS já desenha uma; duas é que era o problema). A função em
 * si não tem nada a ver com splash — quem pergunta hoje é o cronômetro de
 * estudo, para saber se pode contar com o app vivo em segundo plano.
 */
export function isPWA(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches
    || ('standalone' in window.navigator
      && (window.navigator as { standalone?: boolean }).standalone === true)
  );
}
