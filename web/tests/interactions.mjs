// TIANGONG — interaction + accessibility regression checks (fast: ?live=off,
// GLB requests stubbed so the software rasteriser does not slow the run).
import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const OUT = join(ROOT, 'web/tests/shots/interactions');
await mkdir(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4174/';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});

async function newPage(opts = {}) {
  const context = await browser.newContext({
    viewport: opts.viewport || { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    isMobile: !!opts.isMobile,
    hasTouch: !!opts.isMobile,
    reducedMotion: opts.reduced ? 'reduce' : 'no-preference',
  });
  if (opts.clipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  const logs = { errors: [], warnings: [], failed: [] };
  page.on('console', (m) => { if (m.type() === 'error') logs.errors.push(m.text()); });
  page.on('pageerror', (e) => logs.errors.push(String(e)));
  // keep the slow software GLB out of the fast regression run
  await page.route('**/assets/models/armillary.glb', (route) => route.abort());
  await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'live=off', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => { const p = document.getElementById('preloader'); return !p || p.hidden; }, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(700);
  return { page, context, logs };
}

// ── 1. desktop: initial state, skip link, nav, passes, lightbox, copy ──────
{
  const { page, context, logs } = await newPage({ clipboard: true });
  const initial = await page.evaluate(() => {
    const skip = document.querySelector('.skip-link');
    const cs = getComputedStyle(skip);
    return {
      activeNav: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav),
      skipWidth: skip.getBoundingClientRect().width,
      skipClip: cs.clipPath || cs.clip,
      skipTop: Math.round(skip.getBoundingClientRect().top),
      heroClass: document.getElementById('hero').className,
      progress: getComputedStyle(document.getElementById('scroll-progress-bar')).transform,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  check('hero: no nav item active at top', initial.activeNav.length === 0, JSON.stringify(initial.activeNav));
  check('skip link visually hidden at rest', initial.skipWidth <= 1 && /inset|rect/.test(initial.skipClip || ''), `width=${initial.skipWidth} clip=${initial.skipClip}`);
  check('no horizontal overflow (1440)', initial.overflow === 0, `overflow=${initial.overflow}`);

  // keyboard: first Tab reveals skip link
  await page.keyboard.press('Tab');
  const skipFocus = await page.evaluate(() => {
    const a = document.activeElement;
    const r = a.getBoundingClientRect();
    return { cls: a.className, w: Math.round(r.width), h: Math.round(r.height), clip: getComputedStyle(a).clipPath };
  });
  check('skip link becomes visible on keyboard focus', skipFocus.cls.includes('skip-link') && skipFocus.w > 40, JSON.stringify(skipFocus));
  await page.screenshot({ path: join(OUT, 'skip-link-focus.png') });
  await page.keyboard.press('Tab');

  // nav click → section lands below fixed header and becomes active
  await page.locator('.site-nav a[data-nav="observatory"]').click();
  // wait for the smooth anchor scroll to start and settle
  await page.waitForFunction(() => Math.round(window.scrollY) > 100, null, { timeout: 8000 }).catch(() => {});
  let lastY = -1;
  let stable = 0;
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(200);
    const y = await page.evaluate(() => Math.round(window.scrollY));
    if (y === lastY) { stable += 1; if (stable >= 3) break; } else { stable = 0; lastY = y; }
  }
  const navAfter = await page.evaluate(() => {
    const sec = document.getElementById('observatory').getBoundingClientRect();
    const header = document.getElementById('site-header').getBoundingClientRect();
    return {
      active: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav),
      secTop: Math.round(sec.top),
      headerBottom: Math.round(header.bottom),
      ariaCurrent: document.querySelector('.site-nav a.is-active')?.getAttribute('aria-current'),
      progress: getComputedStyle(document.getElementById('scroll-progress-bar')).transform,
    };
  });
  check('nav click scrolls section clear of header', navAfter.secTop >= navAfter.headerBottom - 2, JSON.stringify(navAfter));
  check('section-aware nav marks 悬星台', navAfter.active.length === 1 && navAfter.active[0] === 'observatory', JSON.stringify(navAfter.active));
  check('aria-current set on active nav', navAfter.ariaCurrent === 'location', String(navAfter.ariaCurrent));

  // top again → no active item
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); });
  await page.waitForTimeout(600);
  const backTop = await page.evaluate(() => [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav));
  check('hero: nav clears again after scrolling back to top', backTop.length === 0, JSON.stringify(backTop));

  // armillary pass inspector (clay/wire/normal available; viewer stubbed to fallback)
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    const el = document.querySelector('.arm__plates');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90);
  });
  await page.waitForTimeout(600);
  const passState = await page.evaluate(() => {
    const g = document.querySelector('[data-pass-group="armillary"]');
    const vis = [...g.querySelectorAll('[data-pass-btn]')].filter((b) => !b.hidden).map((b) => b.dataset.passBtn);
    return { vis, title: g.querySelector('[data-pass-title]').textContent, active: g.querySelector('.pass-frame.is-active')?.dataset.pass, index: g.querySelector('[data-pass-index]').textContent };
  });
  const firstAvailable = passState.vis[0];
  check('pass inspector auto-selects first available pass', passState.vis.length > 0 && passState.active === firstAvailable, JSON.stringify(passState));
  if (passState.vis.includes('wire')) {
    await page.locator('[data-pass-group="armillary"] [data-pass-btn="wire"]').click();
    await page.waitForTimeout(500);
    const w = await page.evaluate(() => {
      const g = document.querySelector('[data-pass-group="armillary"]');
      return { active: g.querySelector('.pass-frame.is-active')?.dataset.pass, title: g.querySelector('[data-pass-title]').textContent, selected: g.querySelector('[data-pass-btn="wire"]').getAttribute('aria-selected') };
    });
    check('pass tab switches frame + caption', w.active === 'wire' && /线框/.test(w.title) && w.selected === 'true', JSON.stringify(w));
  }
  // zoom button → dialog
  await page.locator('[data-pass-group="armillary"] [data-pass-zoom]').click();
  await page.waitForTimeout(500);
  const lb = await page.evaluate(() => {
    const d = document.getElementById('lightbox');
    return { open: d.open, src: document.getElementById('lb-img').getAttribute('src'), count: document.getElementById('lb-count').textContent, focus: document.activeElement?.className || '' };
  });
  check('lightbox opens from pass inspector', lb.open && /armillary-/.test(lb.src || ''), JSON.stringify(lb));
  await page.screenshot({ path: join(OUT, 'lightbox-desktop.png') });
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  const lb2 = await page.evaluate(() => ({ src: document.getElementById('lb-img').getAttribute('src'), count: document.getElementById('lb-count').textContent }));
  check('lightbox arrow key navigates', lb2.src !== lb.src && lb2.count !== lb.count, JSON.stringify(lb2));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const lbClosed = await page.evaluate(() => ({ open: document.getElementById('lightbox').open, htmlCls: document.documentElement.className }));
  check('lightbox closes with ESC', !lbClosed.open, JSON.stringify(lbClosed));

  // copy button
  await page.evaluate(() => { const b = document.querySelector('.copy-btn[data-copy]'); b.scrollIntoView({ block: 'center' }); });
  await page.locator('.copy-btn[data-copy]').first().click();
  await page.waitForTimeout(300);
  const copy = await page.evaluate(() => document.querySelector('.copy-btn[data-copy]').innerText);
  check('copy button feedback', /COPIED|已复制/.test(copy), copy);

  // contact sheet zoom figure exists & opens
  const cs = await page.evaluate(() => {
    const figs = [...document.querySelectorAll('.cs-item')].filter((f) => !f.hidden);
    return { count: figs.length, tabindex: figs[0]?.getAttribute('tabindex') };
  });
  check('contact sheet binds zoom to available plate', cs.count > 0 && cs.tabindex === '0', JSON.stringify(cs));

  const realErrors = logs.errors.filter((e) => !/ERR_FAILED|Failed to load resource/.test(e)); // GLB is intentionally stubbed in this fast run
  check('no console errors during desktop interactions', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));
  await context.close();
}

// ── 2. mobile: menu, anchor, overflow, hero state ──────────────────────────
{
  const { page, context, logs } = await newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const m = await page.evaluate(() => ({
    navDisplay: getComputedStyle(document.querySelector('.site-nav')).display,
    toggleDisplay: getComputedStyle(document.getElementById('menu-toggle')).display,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    menuHidden: document.getElementById('mobile-menu').hidden,
  }));
  check('mobile: desktop nav hidden, menu toggle visible', m.navDisplay === 'none' && m.toggleDisplay !== 'none', JSON.stringify(m));
  check('no horizontal overflow (390)', m.overflow === 0, `overflow=${m.overflow}`);
  await page.locator('#menu-toggle').click();
  await page.waitForTimeout(700);
  const open = await page.evaluate(() => ({
    hidden: document.getElementById('mobile-menu').hidden,
    expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'),
    bodyCls: document.body.className,
    label: document.querySelector('[data-menu-label]').textContent,
    focus: document.activeElement?.getAttribute('href') || document.activeElement?.className,
  }));
  check('mobile menu opens and locks scroll', open.hidden === false && open.expanded === 'true' && open.bodyCls.includes('menu-open'), JSON.stringify(open));
  await page.screenshot({ path: join(OUT, 'mobile-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  const closed = await page.evaluate(() => ({
    hidden: document.getElementById('mobile-menu').hidden,
    expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'),
    bodyCls: document.body.className,
    focus: document.activeElement?.id || document.activeElement?.className,
  }));
  check('mobile menu closes with ESC and restores focus', closed.hidden === true && closed.expanded === 'false' && !closed.bodyCls.includes('menu-open') && closed.focus === 'menu-toggle', JSON.stringify(closed));
  // open again and navigate
  await page.locator('#menu-toggle').click();
  await page.locator('#mobile-menu').waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(450);
  await page.locator('.mobile-menu a[href="#chrysalis"]').click();
  await page.waitForTimeout(2600);
  const jumped = await page.evaluate(() => {
    const sec = document.getElementById('chrysalis').getBoundingClientRect();
    return { hidden: document.getElementById('mobile-menu').hidden, top: Math.round(sec.top), bodyCls: document.body.className };
  });
  check('mobile menu link closes menu and jumps to chapter', jumped.hidden === true && jumped.top < 120 && !jumped.bodyCls.includes('menu-open'), JSON.stringify(jumped));
  check('no console errors during mobile interactions', logs.errors.length === 0, logs.errors.slice(0, 2).join(' | '));
  await context.close();
}

// ── 3. reduced motion ──────────────────────────────────────────────────────
{
  const { page, context, logs } = await newPage({ reduced: true });
  const r = await page.evaluate(() => {
    const mq = getComputedStyle(document.querySelector('.marquee__track'));
    const reveal = document.querySelector('.prologue__statement');
    const stat = document.querySelector('[data-counter]');
    const cs = getComputedStyle(reveal);
    return {
      marqueeAnim: mq.animationName,
      revealOpacity: cs.opacity,
      stat: stat.textContent,
      revealTransition: cs.transitionDuration,
    };
  });
  check('reduced motion disables marquee animation', r.marqueeAnim === 'none', JSON.stringify(r));
  check('reduced motion shows reveals immediately', Number(r.revealOpacity) === 1 && r.stat === '04', JSON.stringify(r));
  check('no console errors under reduced motion', logs.errors.length === 0, logs.errors.slice(0, 2).join(' | '));
  await context.close();
}

// ── 4. overflow sweep at common widths ─────────────────────────────────────
{
  const widths = [360, 390, 768, 1024, 1280, 1440, 1920];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  await page.route('**/assets/models/armillary.glb', (route) => route.abort());
  await page.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'live=off', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => document.getElementById('preloader').hidden, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await page.waitForTimeout(250);
    const o = await page.evaluate(() => {
      const doc = document.documentElement;
      const offenders = [];
      if (doc.scrollWidth - doc.clientWidth > 0) {
        for (const el of document.querySelectorAll('body *')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.right > doc.clientWidth + 2 && getComputedStyle(el).position !== 'fixed') {
            const cs = getComputedStyle(el);
            if (cs.overflowX === 'auto' || cs.overflowX === 'scroll' || cs.overflowX === 'hidden' || cs.overflow === 'hidden') continue;
            offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}(${Math.round(r.right)})`);
            if (offenders.length > 5) break;
          }
        }
      }
      return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders };
    });
    check(`no horizontal overflow @${w}`, o.scrollWidth <= o.clientWidth, JSON.stringify(o));
  }
  await context.close();
}

await browser.close();
await writeFile(join(OUT, 'report.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:', failed.map((f) => f.name).join('; ')); process.exitCode = 1; }
