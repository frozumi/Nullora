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
  const fallbackDeadline=performance.now()+900;
  function ready() {
    const veil = document.getElementById('window-veil');
    if (!veil || !document.getElementById('window-mark-ready') || firstShown) return false;
    const style=getComputedStyle(veil);
    if (style.position !== 'fixed' || !veil.getBoundingClientRect().width) return false;
    // Normally wait for the complete paint sheet. If the lifecycle CSS is
    // absent, the independent static sheet is usable before the native's
    // 1.4s watchdog; do not wait indefinitely for a missing asset.
    if(style.getPropertyValue('--wl-lifecycle-assets').trim()!=='1'&&performance.now()<fallbackDeadline)return false;
    firstShown = true;
    // The host starts hidden. Waiting on a hidden window's requestAnimationFrame
    // can deadlock. Signal layout-ready (NOT hardware first-pixel proof).
    void veil.getBoundingClientRect().width;
    const native = window.__TAURI__?.core;
    if (native) {
      const close=veil.querySelector('[data-window-close]');
      if(close){
        const label=prefs.closeToTray===false
          ? (root.lang==='ru'?'Закрыть Nullora':'Quit Nullora')
          : (root.lang==='ru'?'Скрыть в трей':'Hide to tray');
        close.setAttribute('aria-label',label);close.title=label;close.hidden=false;
        close.addEventListener('click',()=>{
          if(!['boot','unavailable'].includes(veil.dataset.phase))return;
          // No observation is available; an explicit early close is immediate.
          try {const action=prefs.closeToTray===false?native.invoke('exit_app'):
            window.__TAURI__.window.getCurrentWindow().hide();Promise.resolve(action).catch(()=>{});}catch{}
        });
      }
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
        const events=window.__TAURI__.event;
        Promise.all([events?.listen('window-presented',receive),events?.listen('window-dismissed',({payload}={})=>{
          if(payload==='os-hide'){
            root.dataset.windowPresentation='hidden';
            document.dispatchEvent(new Event('nullora:window-dismissed'));
          }
        })]).then(signal,signal);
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
    veil.dataset.bootBound='1';
    return true;
  }
  if (!ready()) {
    // CSS layout can become ready *without* a DOM mutation; DOMContentLoaded
    // waits for deferred modules. Observe paint-ready layout independently even
    // if the complete main module graph is intentionally held or fails to load.
    let timer=0,tries=0;
    const stop=()=>{
      watch.disconnect();clearTimeout(timer);
      document.removeEventListener('load',retry,true);
      window.removeEventListener('load',retry,true);
      document.removeEventListener('DOMContentLoaded',retry);
    };
    const retry=()=>{if(firstShown||ready()){stop();return true;}return false;};
    const watch=new MutationObserver(retry);
    watch.observe(root,{childList:true,subtree:true});
    const probe=()=>{if(!retry()&&++tries<84)timer=setTimeout(probe,24);};
    timer=setTimeout(probe,0);
    document.addEventListener('load',retry,true);
    window.addEventListener('load',retry,true);
    document.addEventListener('DOMContentLoaded',retry,{once:true});
  }
})();