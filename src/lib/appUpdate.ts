// O service worker baixa a versão nova em segundo plano e assume a página, mas a
// tela aberta continua com o código antigo — que pode não entender os dados
// novos. Aqui a página recarrega sozinha, sem atropelar quem está preenchendo algo.

/** Depois da última tecla, espera isso antes de recarregar. */
export const TYPING_MS = 60_000;
const CHECK_EVERY_MS = 5 * 60_000;
const RELOAD_GUARD_MS = 60_000;
const GUARD_KEY = 'app-reload-at';

export interface PageActivity { dialogOpen: boolean; fieldFocused: boolean; lastInputMs: number | null }

/** Dá pra recarregar agora sem perder nada do que a pessoa está fazendo? */
export function canReloadNow(a: PageActivity, nowMs: number): boolean {
  if (a.dialogOpen || a.fieldFocused) return false;
  return a.lastInputMs == null || nowMs - a.lastInputMs > TYPING_MS;
}

export function watchAppUpdates(): void {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;

  let lastInputMs: number | null = null;
  document.addEventListener('input', () => { lastInputMs = Date.now(); }, true);
  const activity = (): PageActivity => ({
    dialogOpen: !!document.querySelector('[role="dialog"], [role="alertdialog"]'),
    fieldFocused: !!document.activeElement?.matches('input, textarea, select, [contenteditable="true"]'),
    lastInputMs,
  });

  // na primeira visita o service worker também assume a página: não é versão nova
  let controlled = !!sw.controller;
  let waiting = false;
  sw.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return; }
    if (waiting) return;
    waiting = true;
    const tryReload = () => { if (canReloadNow(activity(), Date.now())) window.location.reload(); };
    window.setInterval(tryReload, 1000);
    tryReload();
  });

  // o navegador sozinho demora a procurar versão nova: procura ao abrir e quando
  // o app volta do segundo plano (instalado no celular, ele não recarrega)
  let lastCheckMs = 0;
  const check = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheckMs < CHECK_EVERY_MS) return;
    lastCheckMs = Date.now();
    void sw.getRegistration().then((r) => r?.update()).catch(() => { /* sem rede: fica pra próxima */ });
  };
  check();
  document.addEventListener('visibilitychange', check);

  // tela que a versão antiga ainda não tinha carregado e já saiu do servidor
  window.addEventListener('vite:preloadError', () => {
    const last = Number(sessionStorage.getItem(GUARD_KEY));
    if (Date.now() - last < RELOAD_GUARD_MS) return; // já tentou: deixa o erro aparecer
    sessionStorage.setItem(GUARD_KEY, String(Date.now()));
    window.location.reload();
  });
}
