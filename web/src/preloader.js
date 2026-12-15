// TIANGONG — overture / preloader.
// Fonts-aware, never traps the visitor: min ~1.35s for the curtain, hard cap 2.5s.
export function initPreloader() {
  const el = document.getElementById('preloader');
  const html = document.documentElement;
  const body = document.body;
  const release = () => {
    body.classList.add('is-ready');
  };
  if (!el) {
    html.classList.remove('is-loading');
    release();
    return Promise.resolve();
  }

  const num = document.getElementById('preloader-num');
  const fill = document.getElementById('preloader-fill');
  const bar = el.querySelector('.preloader__bar');
  const reduced = prefersReduced();
  const started = performance.now();
  const minShow = reduced ? 160 : 1350;
  const hardCap = reduced ? 600 : 2500;

  let target = 14;
  let shown = 0;
  let finishing = false;
  let revealed = false;
  let rafId = 0;
  let last = performance.now();

  const paint = () => {
    const v = Math.max(0, Math.min(100, shown));
    if (num) num.textContent = String(Math.round(v)).padStart(3, '0');
    if (fill) fill.style.transform = `scaleX(${(v / 100).toFixed(4)})`;
    if (bar) bar.setAttribute('aria-valuenow', String(Math.round(v)));
  };

  const loop = (now) => {
    const dt = Math.min(64, Math.max(0, now - last));
    last = now;
    shown += (target - shown) * Math.min(1, dt / 170);
    if (target - shown < 0.35) shown = target;
    paint();
    if (shown < 100 || target < 100) rafId = requestAnimationFrame(loop);
    else rafId = 0;
  };
  rafId = requestAnimationFrame(loop);

  const fonts = (document.fonts && document.fonts.ready)
    ? document.fonts.ready.then(() => {}).catch(() => {})
    : Promise.resolve();
  const loaded = new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', () => resolve(), { once: true });
  });

  fonts.then(() => { target = Math.max(target, 58); });
  loaded.then(() => { target = Math.max(target, 76); });
  Promise.all([fonts, loaded]).then(() => { target = 100; });

  const reveal = () => {
    if (revealed) return;
    revealed = true;
    if (rafId) cancelAnimationFrame(rafId);
    // make sure the counter reads 100 as the curtain lifts
    shown = 100;
    target = 100;
    paint();
    el.classList.add('is-done');
    html.classList.remove('is-loading');
    release();
    const wait = reduced ? 40 : 1500;
    window.setTimeout(() => {
      el.hidden = true;
      el.classList.remove('is-done');
    }, wait);
  };

  const finish = () => {
    if (finishing) return;
    finishing = true;
    target = 100;
    const now = performance.now();
    const minRemain = Math.max(0, minShow - (now - started));
    const capRemain = Math.max(0, hardCap - (now - started));
    const wait = Math.min(minRemain + (reduced ? 0 : 160), capRemain);
    window.setTimeout(reveal, wait);
  };

  // absolute safety net — never keep the exhibition behind the curtain for long
  window.setTimeout(reveal, hardCap);
  Promise.all([fonts, loaded]).then(finish).catch(finish);

  return new Promise((resolve) => {
    const check = () => {
      if (revealed) resolve();
      else window.setTimeout(check, 80);
    };
    check();
  });
}

function prefersReduced() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}
