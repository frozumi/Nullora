export function holdDuration(value) {
  return Number.isInteger(value) && value >= 500 && value <= 3000 ? value : 2000;
}

export function bindHold(button, ms, submit, { doc = document, win = window } = {}) {
  let input;
  let timer;
  const stop = () => {
    clearTimeout(timer);
    input = undefined;
    button.classList.remove('holding');
  };
  const start = (source) => {
    if (input !== undefined) return;
    input = source;
    button.classList.add('holding');
    timer = setTimeout(() => {
      stop();
      if (button.isConnected && !doc.hidden && !button.closest('[inert]')) submit();
    }, ms);
  };
  button.style.setProperty('--hold-time', `${ms}ms`);
  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || input !== undefined) return;
    button.setPointerCapture(event.pointerId);
    start(event.pointerId);
  });
  button.addEventListener('pointermove', (event) => {
    if (input !== event.pointerId) return;
    const box = button.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom) stop();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (event) => {
      if (input === event.pointerId) stop();
    });
  }
  button.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) start(event.key);
  });
  button.addEventListener('keyup', (event) => {
    if (input === event.key) stop();
  });
  button.addEventListener('blur', stop);
  win.addEventListener('blur', stop);
  doc.addEventListener('visibilitychange', stop);
  return () => {
    win.removeEventListener('blur', stop);
    doc.removeEventListener('visibilitychange', stop);
    stop();
  };
}
