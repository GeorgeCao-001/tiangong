// TIANGONG — fixed header, section-aware nav, scroll progress, mobile menu.
export function initChrome() {
  const header = document.getElementById('site-header');
  const bar = document.getElementById('scroll-progress-bar');
  const menu = document.getElementById('mobile-menu');
  const toggle = document.getElementById('menu-toggle');
  const label = toggle ? toggle.querySelector('[data-menu-label]') : null;
  const navLinks = Array.from(document.querySelectorAll('.site-nav a[data-nav]'));
  const menuLinks = Array.from(document.querySelectorAll('.mobile-menu a[data-menu-link]'));
  const sections = Array.from(document.querySelectorAll('main [data-section]'));
  let menuOpen = false;

  function setMenu(open) {
    if (!menu || !toggle) return;
    menuOpen = !!open;
    toggle.setAttribute('aria-expanded', menuOpen ? 'true' : 'false');
    if (label) label.textContent = menuOpen ? '关闭' : '目录';
    header && header.classList.toggle('is-menu-open', menuOpen);
    document.body.classList.toggle('menu-open', menuOpen);
    // keep the page behind the menu out of the tab order / inert while it is open
    const behind = [document.getElementById('main'), document.querySelector('.site-footer')];
    behind.forEach((el) => { if (el) el.inert = menuOpen; });
    if (menuOpen) {
      menu.hidden = false;
      const first = menu.querySelector('a, button');
      if (first) window.setTimeout(() => first.focus({ preventScroll: true }), 120);
    } else {
      menu.hidden = true;
    }
  }

  if (toggle && menu) {
    toggle.addEventListener('click', () => setMenu(!menuOpen));
    menuLinks.forEach((a) => a.addEventListener('click', () => setMenu(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menuOpen) {
        setMenu(false);
        toggle.focus({ preventScroll: true });
      }
    });
    const desktop = window.matchMedia('(min-width: 1025px)');
    const onChange = (e) => { if (e.matches && menuOpen) setMenu(false); };
    if (desktop.addEventListener) desktop.addEventListener('change', onChange);
    else if (desktop.addListener) desktop.addListener(onChange);
  }

  let ticking = false;
  function update() {
    ticking = false;
    const y = window.scrollY || window.pageYOffset || 0;
    const doc = document.documentElement;
    const vh = window.innerHeight || 1;
    const max = Math.max(1, doc.scrollHeight - vh);
    const p = Math.min(1, Math.max(0, y / max));
    if (bar) bar.style.transform = `scaleX(${p.toFixed(4)})`;
    if (header) header.classList.toggle('is-scrolled', y > 28);

    let active = '';
    const probe = y + Math.min(vh * 0.42, 440);
    for (const sec of sections) {
      const top = sec.getBoundingClientRect().top + y;
      if (top <= probe) active = sec.dataset.section || '';
    }
    if (y + vh >= doc.scrollHeight - 4) {
      active = sections.length ? sections[sections.length - 1].dataset.section || active : active;
    }
    navLinks.forEach((a) => {
      const on = a.dataset.nav === active;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    menuLinks.forEach((a) => {
      const on = a.dataset.menuLink === active;
      if (on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  window.addEventListener('load', update);
  if ('ResizeObserver' in window) {
    const main = document.querySelector('main') || document.body;
    const ro = new ResizeObserver(onScroll);
    ro.observe(main);
    ro.observe(document.body);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(onScroll).catch(() => {});
  }
  update();
  return { update, refresh: onScroll };
}
