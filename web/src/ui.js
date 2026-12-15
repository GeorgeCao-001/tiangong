// TIANGONG — scroll reveals, stat counters, small shared UI helpers.
import { pad } from './format.js';

export function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

let revealIO = null;
function getRevealIO() {
  if (revealIO || !('IntersectionObserver' in window)) return revealIO;
  revealIO = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        en.target.classList.add('is-in');
        revealIO.unobserve(en.target);
      }
    }
  }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
  return revealIO;
}

export function observeReveals(root = document) {
  const io = getRevealIO();
  root.querySelectorAll('.reveal, .cover__media').forEach((el) => {
    if (el.classList.contains('is-in')) return;
    if (!io) { el.classList.add('is-in'); return; }
    io.observe(el);
  });
}

// ── counters ───────────────────────────────────────────────────────────────
let countIO = null;
function getCountIO() {
  if (countIO || !('IntersectionObserver' in window)) return countIO;
  countIO = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) {
        countIO.unobserve(en.target);
        runCount(en.target);
      }
    }
  }, { threshold: 0.35 });
  return countIO;
}

export function setCount(el, target, format, duration = 1900) {
  if (!el) return;
  const value = Number(target);
  if (!Number.isFinite(value)) return;
  el._count = { target: value, format, duration };
  if (prefersReducedMotion()) {
    el.textContent = format(value);
    return;
  }
  const io = getCountIO();
  if (!io) { el.textContent = format(value); return; }
  io.observe(el);
}

function runCount(el) {
  const cfg = el._count;
  if (!cfg) return;
  const { target, format, duration } = cfg;
  if (prefersReducedMotion()) { el.textContent = format(target); return; }
  if (el._countRaf) cancelAnimationFrame(el._countRaf);
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 4);
    el.textContent = p < 1 ? format(target * eased) : format(target);
    if (p < 1) el._countRaf = requestAnimationFrame(tick);
    else el._countRaf = 0;
  };
  el._countRaf = requestAnimationFrame(tick);
}

export function initCounters() {
  document.querySelectorAll('[data-counter]').forEach((el) => {
    const target = Number(el.dataset.counter);
    const width = Number(el.dataset.pad || 2);
    setCount(el, target, (v) => pad(v, width), 1500);
  });
}

// sequential stagger index helper (used by atelier steps)
export function stagger(selector, modulo = 3) {
  document.querySelectorAll(selector).forEach((el, i) => {
    el.style.setProperty('--d', String(i % modulo));
  });
}
