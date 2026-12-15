// TIANGONG — live crystal stages: hero canvas + chapter 02 specimen console.
//
// The SDF raymarcher is deliberately heavy for a web page. To keep the
// exhibition responsive everywhere (including software-rendered browsers and
// machines with weak GPUs) the live mode is now OPT-IN:
//   • default            → designed still plate, with a "开启实时渲染" switch
//   • ?live=1 / on      → start the live shader (QA / showcase / forced mode)
//   • ?live=off         → design plate only, no switch
// Live sessions additionally run with capped resolution/steps, a frame-time
// watchdog and WebGL context-loss handling; when a device cannot sustain the
// sculpture in real time the stage falls back to the still plate by itself.
import { mountCrystal } from './crystal.js';
import { prefersReducedMotion } from './ui.js';
import { revealDeferredImage } from './assets.js';

function liveMode() {
  try {
    const p = new URLSearchParams(window.location.search).get('live');
    if (p === 'off' || p === '0' || p === 'false') return 'off';
    if (p === 'on' || p === '1' || p === 'true') return 'on';
  } catch (_) { /* noop */ }
  return 'auto';
}

const LIVE_MODE = liveMode();
let liveEnabled = LIVE_MODE === 'on';

export function liveAllowed() {
  return liveEnabled;
}

let gpuProbe = null;
function probeGPU() {
  if (gpuProbe) return gpuProbe;
  let out = { webgl: false, software: true, renderer: '' };
  try {
    // A strict context fails on software rasterizers (SwiftShader / llvmpipe).
    const strictCanvas = document.createElement('canvas');
    const strict = strictCanvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    const probeCanvas = document.createElement('canvas');
    const gl = strict || probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      const renderer = String(raw || '');
      const software = !strict || /swiftshader|llvmpipe|softpipe|software|basic render|swangle/i.test(renderer);
      out = { webgl: true, software, renderer };
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) { try { lose.loseContext(); } catch (_) { /* noop */ } }
    }
  } catch (_) { /* noop */ }
  gpuProbe = out;
  return out;
}

function heroShift() {
  const w = window.innerWidth || 0;
  const h = window.innerHeight || 1;
  return (w >= 900 && w / h > 1.08) ? 0.23 : 0;
}

function makeSwitch(className) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'live-switch' + (className ? ' ' + className : '');
  b.setAttribute('data-live-switch', '');
  b.innerHTML = '<span>开启实时渲染</span><em>LIVE RENDER</em>';
  return b;
}

function setSwitch(b, cn, en, { disabled = false, pressed = false } = {}) {
  if (!b) return;
  const span = b.querySelector('span');
  const em = b.querySelector('em');
  if (span) span.textContent = cn;
  if (em) em.textContent = en;
  b.disabled = !!disabled;
  if (pressed) b.setAttribute('aria-pressed', 'true');
  else b.removeAttribute('aria-pressed');
}

/* ---------------------------------------------------------------- hero --- */

let heroSwitch = null;
let heroInst = null;
let heroStarting = false;

function heroLabelFor(state) {
  if (!heroSwitch) return;
  if (state === 'live') setSwitch(heroSwitch, '切回静帧', 'STILL PLATE', { pressed: true });
  else if (state === 'slow') setSwitch(heroSwitch, '实时渲染过慢 · 已切回静帧', 'TOO SLOW — STILL PLATE');
  else if (state === 'starting') setSwitch(heroSwitch, '正在点亮实时晶体…', 'IGNITING LIVE');
  else setSwitch(heroSwitch, '开启实时渲染', 'LIVE RENDER');
}

function armHeroSwitch(hero) {
  if (heroSwitch || LIVE_MODE === 'off') return;
  const top = hero.querySelector('.hero__top');
  if (!top) return;
  const gpu = probeGPU();
  heroSwitch = makeSwitch();
  heroSwitch.id = 'live-toggle';
  top.appendChild(heroSwitch);
  if (!gpu.webgl) {
    setSwitch(heroSwitch, '实时渲染不可用', 'WEBGL2 UNAVAILABLE', { disabled: true });
    return;
  }
  if (gpu.software && LIVE_MODE !== 'on') {
    setSwitch(heroSwitch, '软件渲染环境 · 使用静帧', 'SOFTWARE GPU — STILL MODE', { disabled: true });
    heroSwitch.title = '检测到软件渲染（例如 SwiftShader / llvmpipe），实时模式会非常慢。可用 ?live=1 强制尝试。';
    return;
  }
  heroSwitch.addEventListener('click', () => {
    if (heroInst || heroStarting) {
      stopHeroLive();
      return;
    }
    liveEnabled = true;
    heroLabelFor('starting');
    hero.classList.remove('is-fallback');
    hero.classList.add('is-igniting');
    initCrystalHero();
  });
  heroLabelFor('idle');
}

// Called once the page is ready for the hero. Default = designed still plate.
export function prepareHero() {
  const hero = document.getElementById('hero');
  if (!hero) return false;
  if (LIVE_MODE === 'on') {
    hero.classList.add('is-igniting');
    return true;
  }
  hero.classList.add('is-fallback');
  revealDeferredImage(hero);
  armHeroSwitch(hero);
  return false;
}

function stopHeroLive() {
  if (heroSwitch && heroSwitch.disabled) return;
  if (heroInst) {
    try { heroInst.dispose(); } catch (_) { /* noop */ }
    heroInst = null;
  }
  heroStarting = false;
  const hero = document.getElementById('hero');
  if (hero) {
    hero.classList.remove('is-live', 'is-igniting');
    hero.classList.add('is-fallback');
    revealDeferredImage(hero);
  }
  liveEnabled = false;
  heroLabelFor('idle');
}

export function initCrystalHero() {
  const hero = document.getElementById('hero');
  const canvas = document.getElementById('crystal-hero');
  if (!hero || !canvas) return;
  if (heroInst || heroStarting) return;

  const gpu = probeGPU();
  if (LIVE_MODE !== 'on' && (!gpu.webgl || gpu.software || !liveEnabled)) {
    hero.classList.remove('is-igniting');
    hero.classList.add('is-fallback');
    heroLabelFor('idle');
    return;
  }
  liveEnabled = true;
  heroStarting = true;

  const showFallback = (reason) => {
    if (heroInst) {
      try { heroInst.dispose(); } catch (_) { /* noop */ }
      heroInst = null;
    }
    heroStarting = false;
    hero.classList.remove('is-live', 'is-igniting');
    hero.classList.add('is-fallback');
    revealDeferredImage(hero);
    if (reason === 'slow') {
      heroLabelFor('slow');
      window.setTimeout(() => { if (!heroInst && !heroStarting && heroSwitch && !heroSwitch.disabled) heroLabelFor('idle'); }, 5200);
    } else {
      heroLabelFor('idle');
    }
  };

  // Let the "igniting" note paint before the shader compile takes the thread.
  requestAnimationFrame(() => {
    let inst = null;
    try {
      inst = mountCrystal(canvas, {
        seed: 7,
        quality: 'auto',
        interactive: true,
        palette: 'default',
        mode: 'glass',
        shiftX: heroShift(),
        autoRotate: !prefersReducedMotion(),
        onSlow: () => showFallback('slow'),
        onContextLost: () => showFallback('lost'),
      });
    } catch (err) {
      showFallback('error');
      return;
    }
    if (!inst || inst.supported === false) {
      showFallback('unsupported');
      return;
    }
    heroInst = inst;

    const timeout = window.setTimeout(() => {
      if (heroInst === inst) showFallback('timeout');
    }, 18000);

    Promise.resolve(inst.ready)
      .then((ok) => {
        window.clearTimeout(timeout);
        if (!ok || heroInst !== inst) return;
        heroStarting = false;
        hero.classList.remove('is-fallback', 'is-igniting');
        hero.classList.add('is-live');
        heroLabelFor('live');
      })
      .catch(() => {
        window.clearTimeout(timeout);
        if (heroInst === inst) showFallback('error');
      });
  });

  // keep the sculpture right-of-centre on landscape screens, centred on portrait
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      try { heroInst && heroInst.setShift && heroInst.setShift(heroShift()); } catch (_) { /* noop */ }
    }, 140);
  }, { passive: true });

  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (mq && mq.addEventListener) {
    mq.addEventListener('change', (e) => {
      try { heroInst && heroInst.setAutoRotate && heroInst.setAutoRotate(!e.matches); } catch (_) { /* noop */ }
    });
  }
}

/* ------------------------------------------------------------- specimen --- */

let specimenSwitch = null;
let specimenInst = null;
let specimenStarting = false;

function specimenLabelFor(state) {
  if (!specimenSwitch) return;
  if (state === 'live') setSwitch(specimenSwitch, '切到静帧', 'STILL PLATE', { pressed: true });
  else if (state === 'slow') setSwitch(specimenSwitch, '实时渲染过慢 · 已切回静帧', 'TOO SLOW — STILL PLATE');
  else if (state === 'starting') setSwitch(specimenSwitch, '正在点亮实时标本…', 'IGNITING LIVE');
  else setSwitch(specimenSwitch, '开启实时标本', 'LIVE SPECIMEN');
}

function armSpecimenSwitch(root, onStart) {
  if (specimenSwitch || LIVE_MODE === 'off') return;
  const consoleEl = root.querySelector('.live__console');
  if (!consoleEl) return;
  const gpu = probeGPU();
  specimenSwitch = makeSwitch('live-switch--specimen');
  consoleEl.appendChild(specimenSwitch);
  if (!gpu.webgl) {
    setSwitch(specimenSwitch, '实时渲染不可用', 'WEBGL2 UNAVAILABLE', { disabled: true });
    return;
  }
  if (gpu.software && LIVE_MODE !== 'on') {
    setSwitch(specimenSwitch, '软件渲染环境 · 使用静帧', 'SOFTWARE GPU — STILL MODE', { disabled: true });
    specimenSwitch.title = '检测到软件渲染（例如 SwiftShader / llvmpipe）。可用 ?live=1 强制尝试。';
    return;
  }
  specimenSwitch.addEventListener('click', () => {
    if (specimenInst || specimenStarting) {
      if (specimenInst) {
        try { specimenInst.dispose(); } catch (_) { /* noop */ }
      }
      specimenInst = null;
      specimenStarting = false;
      liveEnabled = false;
      fallbackSpecimen();
      specimenLabelFor('idle');
      return;
    }
    liveEnabled = true;
    specimenLabelFor('starting');
    root.classList.remove('is-fallback');
    root.classList.add('is-igniting');
    onStart();
  });
  specimenLabelFor('idle');
}

function fallbackSpecimen(root, disableAll = true) {
  if (!root) return;
  root.classList.remove('is-igniting');
  root.classList.add('is-fallback');
  if (disableAll) {
    root.querySelectorAll('.live__console button:not([data-live-switch])').forEach((b) => { b.disabled = true; });
  }
  revealDeferredImage(root);
}

export function initSpecimen() {
  const root = document.querySelector('[data-specimen]');
  if (!root) return;
  const canvas = root.querySelector('[data-specimen-canvas]');
  const seedTags = Array.from(root.querySelectorAll('[data-specimen-seed]'));
  const seedBig = root.querySelector('[data-specimen-seed-big]');
  const randomizeBtn = root.querySelector('[data-specimen-randomize]');
  const modeBtns = Array.from(root.querySelectorAll('[data-specimen-mode]'));
  const pauseBtn = root.querySelector('[data-specimen-pause]');
  const rotateBtn = root.querySelector('[data-specimen-rotate]');
  const pauseLabel = pauseBtn ? pauseBtn.querySelector('[data-toggle-label]') : null;
  const pauseLabelEn = pauseBtn ? pauseBtn.querySelector('[data-toggle-label-en]') : null;
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduced = !!(mq && mq.matches);

  const state = { seed: 23, mode: 'glass', paused: reduced, autoRotate: !reduced };

  const syncSeed = () => {
    const s = String(state.seed).padStart(4, '0');
    seedTags.forEach((el) => { el.textContent = s; });
    if (seedBig) seedBig.textContent = s;
  };
  const syncUI = () => {
    modeBtns.forEach((b) => {
      const on = b.dataset.specimenMode === state.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (pauseBtn) pauseBtn.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    if (rotateBtn) {
      rotateBtn.setAttribute('aria-pressed', state.autoRotate ? 'true' : 'false');
      rotateBtn.classList.toggle('is-on', state.autoRotate);
    }
    if (pauseLabel) pauseLabel.textContent = state.paused ? '继续' : '暂停';
    if (pauseLabelEn) pauseLabelEn.textContent = state.paused ? 'RESUME' : 'PAUSE';
    syncSeed();
  };

  function showSpecimenFallback(reason) {
    if (specimenInst) {
      try { specimenInst.dispose(); } catch (_) { /* noop */ }
      specimenInst = null;
    }
    specimenStarting = false;
    fallbackSpecimen(root);
    if (reason === 'slow') {
      specimenLabelFor('slow');
      window.setTimeout(() => {
        if (!specimenInst && !specimenStarting && specimenSwitch && !specimenSwitch.disabled) specimenLabelFor('idle');
      }, 5200);
    } else {
      specimenLabelFor('idle');
    }
  }

  function mount() {
    if (specimenInst || specimenStarting) return;
    const gpu = probeGPU();
    if (!canvas || !liveEnabled || !gpu.webgl) { fallbackSpecimen(root); specimenLabelFor('idle'); return; }
    specimenStarting = true;
    specimenLabelFor('starting');
    root.classList.remove('is-fallback');
    root.classList.add('is-igniting');
    // let the "igniting" note paint before the shader compile takes the main thread
    requestAnimationFrame(() => requestAnimationFrame(() => {
      root.querySelectorAll('.live__console button:not([data-live-switch])').forEach((b) => { b.disabled = false; });
      let inst = null;
      try {
        inst = mountCrystal(canvas, {
          seed: state.seed,
          quality: 'low',
          interactive: true,
          palette: 'default',
          mode: state.mode,
          autoRotate: state.autoRotate,
          paused: state.paused,
          shiftX: 0,
          onSlow: () => showSpecimenFallback('slow'),
          onContextLost: () => showSpecimenFallback('lost'),
        });
      } catch (err) {
        showSpecimenFallback('error');
        return;
      }
      if (!inst || inst.supported === false) {
        showSpecimenFallback('unsupported');
        return;
      }
      specimenInst = inst;
      const timeout = window.setTimeout(() => {
        if (specimenInst === inst) showSpecimenFallback('timeout');
      }, 15000);
      Promise.resolve(inst.ready)
        .then((ok) => {
          window.clearTimeout(timeout);
          if (!ok || specimenInst !== inst) return;
          specimenStarting = false;
          root.classList.remove('is-igniting', 'is-fallback');
          specimenLabelFor('live');
        })
        .catch(() => {
          window.clearTimeout(timeout);
          if (specimenInst === inst) showSpecimenFallback('error');
        });
    }));
  }

  // Start in the reliable still state; live is mounted on request (or ?live=1).
  fallbackSpecimen(root);
  armSpecimenSwitch(root, mount);
  if (LIVE_MODE === 'on') {
    specimenStarting = false;
    liveEnabled = true;
    if ('IntersectionObserver' in window) {
      const mountIO = new IntersectionObserver((entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          mountIO.disconnect();
          mount();
        }
      }, { rootMargin: '400px 0px' });
      mountIO.observe(root);
    } else {
      mount();
    }
  }
  syncUI();

  if (randomizeBtn) {
    randomizeBtn.addEventListener('click', () => {
      state.seed = Math.floor(Math.random() * 9000) + 1000;
      try { specimenInst && specimenInst.setSeed && specimenInst.setSeed(state.seed); } catch (_) { /* noop */ }
      syncSeed();
      if (seedBig && seedBig.animate && !prefersReducedMotion()) {
        try {
          seedBig.animate(
            [{ transform: 'translateY(8px)', opacity: 0.25 }, { transform: 'none', opacity: 1 }],
            { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)' }
          );
        } catch (_) { /* noop */ }
      }
    });
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.specimenMode || 'glass';
      try { specimenInst && specimenInst.setMode && specimenInst.setMode(state.mode); } catch (_) { /* noop */ }
      syncUI();
    });
  });

  if (pauseBtn) {
    pauseBtn.addEventListener('click', () => {
      state.paused = !state.paused;
      try { specimenInst && specimenInst.setPaused && specimenInst.setPaused(state.paused); } catch (_) { /* noop */ }
      syncUI();
    });
  }
  if (rotateBtn) {
    rotateBtn.addEventListener('click', () => {
      state.autoRotate = !state.autoRotate;
      try { specimenInst && specimenInst.setAutoRotate && specimenInst.setAutoRotate(state.autoRotate); } catch (_) { /* noop */ }
      syncUI();
    });
  }

  if (mq && mq.addEventListener) {
    mq.addEventListener('change', (e) => {
      reduced = e.matches;
      if (reduced) {
        state.paused = true;
        state.autoRotate = false;
        try { specimenInst && specimenInst.setPaused && specimenInst.setPaused(true); } catch (_) { /* noop */ }
        try { specimenInst && specimenInst.setAutoRotate && specimenInst.setAutoRotate(false); } catch (_) { /* noop */ }
        syncUI();
      }
    });
  }
}
