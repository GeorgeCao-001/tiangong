// TIANGONG — keyboard-accessible plate lightbox (native <dialog>).
let dialog = null;
let imgEl, titleEl, metaEl, countEl, prevBtn, nextBtn, closeBtn;
let items = [];
let index = 0;

export function initLightbox() {
  dialog = document.getElementById('lightbox');
  if (!dialog) return;
  imgEl = document.getElementById('lb-img');
  titleEl = document.getElementById('lb-title');
  metaEl = document.getElementById('lb-meta');
  countEl = document.getElementById('lb-count');
  prevBtn = dialog.querySelector('[data-lb-prev]');
  nextBtn = dialog.querySelector('[data-lb-next]');
  closeBtn = dialog.querySelector('[data-lb-close]');

  closeBtn && closeBtn.addEventListener('click', closeLightbox);
  prevBtn && prevBtn.addEventListener('click', () => show(index - 1));
  nextBtn && nextBtn.addEventListener('click', () => show(index + 1));

  // click on the empty backdrop closes
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.classList.contains('lightbox__stage')) closeLightbox();
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeLightbox();
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('lightbox-open');
    if (imgEl) imgEl.removeAttribute('src');
    items = [];
  });

  document.addEventListener('keydown', (e) => {
    if (!dialog.open) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
  });

  initZoomables();
}

function show(i) {
  if (!items.length) return;
  index = Math.max(0, Math.min(items.length - 1, i));
  const it = items[index];
  if (imgEl) {
    imgEl.src = it.src;
    imgEl.alt = it.alt || it.title || '图版';
  }
  if (titleEl) titleEl.textContent = it.title || '';
  if (metaEl) metaEl.textContent = it.meta || '';
  if (countEl) countEl.textContent = `${String(index + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
  const multi = items.length > 1;
  if (prevBtn) { prevBtn.hidden = !multi; prevBtn.disabled = index === 0; }
  if (nextBtn) { nextBtn.hidden = !multi; nextBtn.disabled = index === items.length - 1; }
}

export function openLightbox(list, start = 0) {
  if (!dialog) return;
  items = (list || []).filter((it) => it && it.src);
  if (!items.length) return;
  show(Math.max(0, Math.min(start, items.length - 1)));
  document.documentElement.classList.add('lightbox-open');
  if (!dialog.open) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  if (closeBtn) closeBtn.focus({ preventScroll: true });
}

function closeLightbox() {
  if (!dialog || !dialog.open) return;
  if (typeof dialog.close === 'function') dialog.close();
  else { dialog.removeAttribute('open'); dialog.dispatchEvent(new Event('close')); }
}

function initZoomables() {
  const groups = new Map();
  document.querySelectorAll('[data-zoom-group]').forEach((el) => {
    if (el.closest('.pass') || el.classList.contains('pass-frame')) return;
    const img = el.querySelector('img[data-asset]');
    if (!img || img.hidden || !img.getAttribute('src')) return;
    const key = el.dataset.zoomGroup;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({
      el,
      src: img.getAttribute('src'),
      alt: img.getAttribute('alt') || '',
      title: el.dataset.zoomCaption || '',
      meta: '',
    });
  });

  groups.forEach((list) => {
    if (!list.length) return;
    const payload = list.map((i) => ({ src: i.src, alt: i.alt, title: i.title, meta: i.meta }));
    list.forEach((it, i) => {
      it.el.setAttribute('tabindex', '0');
      it.el.setAttribute('role', 'button');
      it.el.setAttribute('aria-label', `放大查看：${it.title || '图版'}`);
      it.el.addEventListener('click', () => openLightbox(payload, i));
      it.el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(payload, i);
        }
      });
    });
  });
}
