// TIANGONG — atelier: SDF excerpt from the real crystal.js, copy buttons, stagger.
import crystalSource from './crystal.js?raw';
import { stagger } from './ui.js';

export function initAtelier() {
  stagger('.process__step', 3);
  sortContactSheet();
  initChisel();
  initCopyButtons();
}

// keep the contact sheet in label order (all clay, all wire, all normal) even
// when only some chapters have delivered their passes
function sortContactSheet() {
  const grid = document.querySelector('.contact__grid');
  if (!grid) return;
  const items = Array.from(grid.children).filter((el) => el.classList.contains('cs-item'));
  items.sort((a, b) => {
    const key = (el) => (el.querySelector('figcaption i') || {}).textContent || '';
    return key(a).localeCompare(key(b));
  });
  items.forEach((el) => grid.appendChild(el));
}

function initChisel() {
  const card = document.querySelector('[data-chisel]');
  const codeEl = document.querySelector('[data-chisel-code]');
  if (!card || !codeEl) return;
  const src = typeof crystalSource === 'string' ? crystalSource : '';
  const excerpt = extractFunction(src, /vec2\s+map\s*\(\s*vec3\s+\w+\s*\)\s*\{/) || extractFunction(src, /float\s+map\s*\(\s*vec3\s+\w+\s*\)\s*\{/);
  if (!excerpt) return; // placeholder / no GLSL present → keep card hidden
  codeEl.innerHTML = highlight(excerpt);
  card.hidden = false;
}

function extractFunction(src, re) {
  const m = src.match(re);
  if (!m) return '';
  const openIdx = src.indexOf('{', m.index + m[0].length - 1);
  if (openIdx < 0) return '';
  let depth = 0;
  let end = -1;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  if (end < 0) return '';
  // include the line start and up to 3 directly preceding comment lines
  let start = src.lastIndexOf('\n', m.index) + 1;
  for (let k = 0; k < 3; k++) {
    const prevEnd = start - 1;
    if (prevEnd <= 0) break;
    const prevStart = src.lastIndexOf('\n', prevEnd - 1) + 1;
    const line = src.slice(prevStart, prevEnd).trim();
    if (line.startsWith('//')) start = prevStart;
    else break;
  }
  let text = src.slice(start, end);
  // template-literal safety: never leak backticks or ${ into the code plate
  if (/`|\$\{/.test(text)) return '';
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length > 34) {
    lines.length = 34;
    lines.push('  // …');
  }
  return lines.join('\n');
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(code) {
  const KEYWORDS = /\b(float|vec2|vec3|vec4|int|bool|void|struct|uniform|const|out|in|for|while|if|else|return|break|continue|true|false)\b/g;
  return code.split('\n').map((line) => {
    const ci = line.indexOf('//');
    const codePart = ci >= 0 ? line.slice(0, ci) : line;
    const comment = ci >= 0 ? line.slice(ci) : '';
    let html = escapeHtml(codePart);
    html = html.replace(KEYWORDS, '<span class="kw">$1</span>');
    html = html.replace(/(\d+\.\d*|\.\d+|\b\d+\b)/g, '<span class="num">$1</span>');
    if (comment) html += `<span class="cm">${escapeHtml(comment)}</span>`;
    return html;
  }).join('\n');
}

function initCopyButtons() {
  document.querySelectorAll('[data-copy]').forEach((btn) => {
    const original = btn.innerHTML;
    let timer = 0;
    btn.addEventListener('click', async () => {
      const text = btn.dataset.copy || '';
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch (_) { ok = false; }
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (_) { ok = false; }
      }
      btn.classList.toggle('is-copied', ok);
      btn.innerHTML = ok ? '已复制 <em>COPIED</em>' : '请手动复制 <em>COPY</em>';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        btn.innerHTML = original;
        btn.classList.remove('is-copied');
      }, 1700);
    });
  });
}
