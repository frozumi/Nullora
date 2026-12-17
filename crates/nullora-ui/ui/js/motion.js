import { allowsMotion, fx } from './fx.js';

const TAU = Math.PI * 2;
const random = (min, max) => min + Math.random() * (max - min);

export function trackButtonLight() {
  let active;
  const reset = () => {
    active?.style.removeProperty('--light-x');
    active?.style.removeProperty('--light-y');
    active?.style.removeProperty('--magnet-x');
    active?.style.removeProperty('--magnet-y');
    active = null;
  };
  document.addEventListener('pointermove', (event) => {
    const button = allowsMotion() && event.pointerType !== 'touch'
      ? event.target.closest?.('.btn.solid:not(.settings *, .hold-confirm, :disabled, [aria-disabled="true"])')
      : null;
    if (active && active !== button) reset();
    if (!button) return;
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    active = button;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    button.style.setProperty('--light-x', `${x * 100}%`);
    button.style.setProperty('--light-y', `${y * 100}%`);
    if (fx.tier() === 3) {
      button.style.setProperty('--magnet-x', `${(x - .5) * 5}px`);
      button.style.setProperty('--magnet-y', `${(y - .5) * 4}px`);
    }
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', reset);
}

export function updateStepTrack(track, total, current) {
  if (track.childElementCount !== total) {
    const steps = Array.from({ length: total }, () => {
      const step = document.createElement('span');
      const marker = document.createElement('i');
      marker.setAttribute('aria-hidden', 'true');
      step.append(marker);
      return step;
    });
    track.replaceChildren(...steps);
  }
  for (const [index, step] of Array.from(track.children).entries()) {
    step.classList.toggle('done', index < current);
    step.classList.toggle('current', index === current);
  }
}

export function mountParticles(canvas) {
  const context = canvas.getContext('2d');
  if (!context) return { setActive() {} };

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: 0, y: 0, inside: false };
  let particles = [];
  let width = 0;
  let height = 0;
  let focusX = 0;
  let focusY = 0;
  let time = 0;
  let last = 0;
  let frame = 0;
  let active = false;
  let color = '';

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    focusX = width / 2;
    focusY = height / 2;
    const count = Math.min(700, Math.round(width * height / 3000));
    particles = Array.from({ length: count }, () => ({
      x: random(0, width),
      y: random(0, height),
      vx: random(-0.12, 0.12),
      vy: random(-0.12, 0.12),
      radius: random(0.8, 1.6),
    }));
    sync();
  }

  function tick(now) {
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    const step = dt * 60;
    const ease = 1 - 0.93 ** step;
    last = now;
    time += dt;
    const x = pointer.inside ? pointer.x : width * (0.5 + 0.3 * Math.sin(time * 0.23));
    const y = pointer.inside ? pointer.y : height * (0.5 + 0.3 * Math.sin(time * 0.31 + 1));
    focusX += (x - focusX) * ease;
    focusY += (y - focusY) * ease;
    context.clearRect(0, 0, width, height);
    context.fillStyle = color;
    for (const point of particles) {
      point.x += point.vx * step;
      point.y += point.vy * step;
      if (point.x < -20) point.x = width + 20;
      if (point.x > width + 20) point.x = -20;
      if (point.y < -20) point.y = height + 20;
      if (point.y > height + 20) point.y = -20;
      const dx = focusX - point.x;
      const dy = focusY - point.y;
      const distance = Math.hypot(dx, dy) || 1;
      const nearness = Math.max(0, 1 - distance / 170);
      const response = nearness * nearness * (3 - 2 * nearness);
      point.x += (dx / distance) * response * 0.18 * step;
      point.y += (dy / distance) * response * 0.18 * step;
      context.globalAlpha = 0.25 + 0.70 * response;
      context.beginPath();
      context.arc(point.x, point.y, point.radius + 2.2 * response, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    if (active && !reduced.matches && !document.hidden && width > 0 && height > 0) {
      if (!frame) frame = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      context.clearRect(0, 0, width, height);
    }
  }

  function recolor() {
    color = getComputedStyle(canvas).color;
  }

  window.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - box.left) / box.width) * width;
    pointer.y = ((event.clientY - box.top) / box.height) * height;
    pointer.inside = pointer.x > -80 && pointer.y > -80 && pointer.x < width + 80 && pointer.y < height + 80;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.inside = false; });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);
  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(recolor).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  recolor();
  resize();

  return {
    setActive(value) {
      if (active === value) return;
      active = value;
      sync();
    },
  };
}
