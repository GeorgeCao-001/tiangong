// TIANGONG — render-pass inspector (beauty / clay / wire / normal).
// Frames, tabs and the lightbox are all derived from what actually exists.
import { openLightbox } from './lightbox.js';

export function initPasses() {
  document.querySelectorAll('[data-pass-group]').forEach((group) => {
    const frames = Array.from(group.querySelectorAll('.pass-frame[data-pass]'));
    if (!frames.length) return;
    const buttons = Array.from(group.querySelectorAll('[data-pass-btn]'));
    const tabsEl = group.querySelector('[data-pass-tabs]');
    const titleEl = group.querySelector('[data-pass-title]');
    const descEl = group.querySelector('[data-pass-desc]');
    const indexEl = group.querySelector('[data-pass-index]');
    const zoomBtn = group.querySelector('[data-pass-zoom]');

    const info = frames.map((frame) => {
      const img = frame.querySelector('img[data-asset]');
      const available = !!(img && img.getAttribute('src') && !img.hidden);
      return {
        pass: frame.dataset.pass,
        frame,
        img,
        available,
        title: frame.dataset.title || '',
        desc: frame.dataset.desc || '',
      };
    });
    const available = info.filter((i) => i.available);

    // hide buttons for passes that have not landed yet
    buttons.forEach((btn) => {
      const it = info.find((i) => i.pass === btn.dataset.passBtn);
      if (!it || !it.available) btn.hidden = true;
    });

    if (!available.length) {
      group.classList.add('is-empty');
      frames.forEach((f, idx) => f.classList.toggle('is-active', idx === 0));
      if (tabsEl) tabsEl.hidden = true;
      if (zoomBtn) zoomBtn.hidden = true;
      if (titleEl) titleEl.textContent = '图版制作中 · PLATE IN PREPARATION';
      if (descEl) descEl.textContent = '通道图版就位后自动呈现';
      if (indexEl) { indexEl.textContent = ''; indexEl.hidden = true; }
      return;
    }

    let active = available.some((i) => i.pass === 'hero') ? 'hero' : available[0].pass;

    function select(pass, focus = false) {
      const it = available.find((i) => i.pass === pass);
      if (!it) return;
      active = pass;
      frames.forEach((f) => f.classList.toggle('is-active', f.dataset.pass === pass));
      buttons.forEach((b) => {
        const on = b.dataset.passBtn === pass;
        b.classList.toggle('is-active', on);
        if (b.getAttribute('role') === 'tab') b.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on && focus) b.focus({ preventScroll: true });
      });
      if (titleEl) titleEl.textContent = it.title;
      if (descEl) descEl.textContent = it.desc;
      const n = available.indexOf(it);
      if (indexEl) {
        indexEl.hidden = false;
        indexEl.textContent = `${String(n + 1).padStart(2, '0')} / ${String(available.length).padStart(2, '0')}`;
      }
      if (zoomBtn) zoomBtn.setAttribute('aria-label', `放大查看：${it.title}`);
    }

    buttons.forEach((btn) => {
      if (btn.hidden) return;
      btn.addEventListener('click', () => select(btn.dataset.passBtn));
    });

    // roving tab keyboard support
    if (tabsEl) {
      tabsEl.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        const visible = buttons.filter((b) => !b.hidden);
        if (!visible.length) return;
        const cur = visible.findIndex((b) => b.dataset.passBtn === active);
        let next = cur < 0 ? 0 : cur;
        if (e.key === 'ArrowLeft') next = (cur - 1 + visible.length) % visible.length;
        if (e.key === 'ArrowRight') next = (cur + 1) % visible.length;
        if (e.key === 'Home') next = 0;
        if (e.key === 'End') next = visible.length - 1;
        e.preventDefault();
        select(visible[next].dataset.passBtn, true);
      });
    }

    // stage click + zoom button open the lightbox with the available passes
    const list = available.map((i) => ({
      src: i.img.getAttribute('src'),
      alt: i.img.getAttribute('alt') || i.title,
      title: i.title,
      meta: i.desc,
    }));
    frames.forEach((frame) => {
      const it = info.find((i) => i.frame === frame);
      if (!it || !it.available) return;
      frame.style.cursor = 'zoom-in';
      frame.addEventListener('click', () => openLightbox(list, available.indexOf(it)));
    });
    if (zoomBtn) {
      zoomBtn.addEventListener('click', () => {
        const n = available.findIndex((i) => i.pass === active);
        openLightbox(list, n < 0 ? 0 : n);
      });
    }

    select(active);
  });
}
