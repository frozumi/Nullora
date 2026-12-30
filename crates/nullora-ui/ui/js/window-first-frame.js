// Standalone and intentionally classic: the first frame does not depend on the
// large ES-module graph, web fonts, a service reply or any privileged action.
(() => {
  'use strict';
  const root = document.documentElement;
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('nullora.prefs') || '{}') || {}; } catch {}
  root.dataset.theme = prefs.theme === 'dark' || (!['light','dark'].includes(prefs.theme) &&
    matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  root.dataset.lookStyle = prefs.lookStyle === 'classic' ? 'classic' : 'glass';
  root.lang = prefs.lang === 'ru' ? 'ru' : 'en';
  root.dataset.windowStill = String(prefs.fxMode === 'static' || prefs.fxMode === 'minimal' ||
    prefs.anim === false || prefs.contrast === true);
  let firstShown = false;
  function ready() {
    const veil = document.getElementById('window-veil');
    if (!veil || !document.getElementById('window-mark-ready') || firstShown) return false;
    if (getComputedStyle(veil).position !== 'fixed' || !veil.getBoundingClientRect().width) return false;
    const statusLabel=veil.querySelector('[data-window-status]');
    if(statusLabel)statusLabel.textContent=root.lang==='ru'?'Открытие приложения…':'Opening app…';
    firstShown = true;
    // The host starts hidden. Waiting on a hidden window's requestAnimationFrame
    // can deadlock. Signal layout-ready (NOT hardware first-pixel proof).
    void veil.getBoundingClientRect().width;
    const native = window.__TAURI__?.core;
    if (native) {
      let signalled = false;
      const signal=()=>{
        if(signalled)return;
        signalled=true;
        try { Promise.resolve(native.invoke('window_shell_ready')).catch(()=>{}); } catch {}
      };
      const receive=({payload}={})=>{
        if(payload!=='cold'&&payload!=='restore')return;
        root.dataset.windowPresentation=payload;
        document.dispatchEvent(new CustomEvent('nullora:window-presented',{detail:payload}));
      };
      try {
        // Register before requesting the initial show. A bad listener may not
        // hold the native shell hostage; the host also has its own watchdog.
        Promise.resolve(window.__TAURI__.event?.listen('window-presented',receive)).then(signal,signal);
        setTimeout(signal,65);
      } catch { signal(); }
    } else root.dataset.windowPresentation = 'web';
    const fail = () => {
      if (veil.dataset.phase !== 'boot') return;
      veil.dataset.phase = 'unavailable';
      const label=veil.querySelector('[data-window-status]');
      if (label) label.textContent = root.lang === 'ru' ? 'Не удалось открыть интерфейс' : 'The interface could not open';
      const retry=veil.querySelector('[data-window-retry]');
      if (retry) {retry.textContent = root.lang === 'ru' ? 'Повторить' : 'Try again'; retry.hidden = false;}
      // Nothing in this fallback retries a VPN, reaches the service or installs anything.
    };
    // Start even if main.js itself never executes. There is always a way to retry.
    const timeout = window.setTimeout(fail, 6000);
    const stop = () => { clearTimeout(timeout); };
    document.addEventListener('nullora:shell-mounted', stop, {once:true});
    veil.querySelector('[data-window-retry]')?.addEventListener('click', () => location.reload());
    return true;
  }
  if (!ready()) {
    const watch = new MutationObserver(() => { if (ready()) watch.disconnect(); });
    watch.observe(root, {childList:true, subtree:true});
    const retry=()=>{if(!firstShown&&!ready())return;watch.disconnect();window.removeEventListener('load',retry,true);};
    window.addEventListener('load',retry,true);
    document.addEventListener('DOMContentLoaded',retry,{once:true});
  }
})();