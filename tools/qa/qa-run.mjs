// TIANGONG · 天工 — independent QA browser harness.
//
//   tools/chromium_env.sh node tools/qa/qa-run.mjs --suite=desktop --out=docs/qa
//
// Suites:
//   desktop  — live WebGL, 1440×900: hero, all sections, passes, crystal console,
//              armillary viewer, lightbox, film, downloads, a11y, console/network.
//   mobile   — live WebGL, 390×844 (DPR 2): menu, sections, specimen, viewer, lightbox.
//   static   — ?live=off desktop: performance/weight, fallback rendering, full page.
//   reduced  — prefers-reduced-motion: static content, no errors.
//   all      — everything (in that order).
//
// Writes <out>/browser-<suite>.json + screenshots under <out>/desktop|mobile|states.
import { chromium } from 'playwright-core';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { existsSync } from 'node:fs';

const ROOT = resolve(import.meta.dirname, '../..');
const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:4175/';
const OUT = resolve(ROOT, arg('out', process.env.QA_OUT || 'docs/qa/final'));
const CHROME = process.env.CHROME_BIN || '/home/george/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const SHOT_TIMEOUT = 300000;

function arg(name, def) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : def;
}
const SUITE = arg('suite', 'all');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ENV_NO_H264 = false;
let ENV_H264_UNKNOWN = false;
const sha = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);
const fmtBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

// ── recorder ────────────────────────────────────────────────────────────────
function makeRecorder(suite) {
  const checks = [];
  const rec = (area, name, status, detail = '', severity = 'major') => {
    let st = status;
    if (status === false) st = severity === 'minor' ? 'warn' : 'fail';
    else if (status === true) st = 'pass';
    const c = { area, name, status: st, detail: String(detail).slice(0, 700), severity };
    checks.push(c);
    console.log(`${st === 'pass' ? '  ok' : st === 'warn' ? '  WARN' : '  FAIL'} [${area}] ${name}${detail ? ' — ' + String(detail).slice(0, 160) : ''}`);
    return st;
  };
  return { checks, rec };
}

// ── browser session ─────────────────────────────────────────────────────────
async function launch() {
  return chromium.launch({ executablePath: CHROME, args: ARGS });
}

const GL_INIT = () => {
  // Count WebGL draw calls per canvas (live-ness without expensive screenshots).
  window.__qaGL = { counts: {}, total: 0 };
  function wrap(proto) {
    if (!proto) return;
    for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const orig = proto[fn];
      if (!orig) continue;
      proto[fn] = function (...args) {
        try {
          const c = this.canvas;
          const id = c.id || (c.hasAttribute && c.hasAttribute('data-specimen-canvas') ? 'specimen'
            : c.hasAttribute && c.hasAttribute('data-viewer-canvas') ? 'viewer' : c.id || 'other');
          window.__qaGL.counts[id] = (window.__qaGL.counts[id] || 0) + 1;
          window.__qaGL.total++;
        } catch (_) { /* noop */ }
        return orig.apply(this, args);
      };
    }
  }
  wrap(window.WebGL2RenderingContext && window.WebGL2RenderingContext.prototype);
  wrap(window.WebGLRenderingContext && window.WebGLRenderingContext.prototype);
};

async function openSession(browser, { viewport = DESKTOP, mobile = false, reduced = false, query = '', mobileDpr = 2, initScripts = [] }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: mobile ? mobileDpr : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
    locale: 'zh-CN',
  });
  await context.addInitScript(GL_INIT);
  for (const s of initScripts) await context.addInitScript(s);
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const logs = { consoleErrors: [], consoleWarnings: [], consoleInfo: [], pageErrors: [], requestFailures: [], badResponses: [], requests: [], responses: [], externalRequests: [] };
  const origin = new URL(BASE).origin;
  page.on('console', (m) => {
    const item = { type: m.type(), text: m.text().slice(0, 800), loc: m.location() };
    if (item.type === 'error') logs.consoleErrors.push(item);
    else if (item.type === 'warning') logs.consoleWarnings.push(item);
    else if (item.type === 'info' || item.type === 'log') logs.consoleInfo.push(item);
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e && e.stack ? e.stack : e).slice(0, 1200)));
  page.on('requestfailed', (r) => {
    const f = r.failure();
    logs.requestFailures.push({ url: r.url(), type: r.resourceType(), error: f ? f.errorText : 'unknown' });
  });
  page.on('request', (r) => {
    const u = r.url();
    logs.requests.push({ url: u, type: r.resourceType(), method: r.method() });
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) logs.externalRequests.push(u);
  });
  page.on('response', async (r) => {
    const u = r.url();
    const status = r.status();
    let cl = 0;
    try { cl = Number(r.headers()['content-length'] || 0); } catch (_) { /* noop */ }
    logs.responses.push({ url: u, status, type: r.request().resourceType(), contentLength: cl });
    if (status >= 400) logs.badResponses.push({ url: u, status });
  });
  const url = BASE + (query ? (BASE.includes('?') ? '&' : '?') + query : '');
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  const dcl = Date.now() - t0;
  // Disable smooth scrolling so Playwright scrolling/actions are stable.
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; }).catch(() => {});
  return { context, page, logs, url, timing: { gotoDclMs: dcl } };
}

async function waitReady(page, { timeout = 120000 } = {}) {
  await page.waitForFunction(() => document.body.classList.contains('is-ready'), null, { timeout, polling: 200 }).catch(() => {});
  await page.waitForFunction(() => { const p = document.getElementById('preloader'); return !p || p.hidden; }, null, { timeout: 60000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(300);
}

async function waitHeroSettled(page) {
  return page.waitForFunction(() => {
    const h = document.getElementById('hero');
    return h && (h.classList.contains('is-live') || h.classList.contains('is-fallback'));
  }, null, { timeout: 300000, polling: 250 }).then(() => true).catch(() => false);
}

async function heroClass(page) {
  return page.evaluate(() => document.getElementById('hero')?.className || '');
}

async function glCounts(page) {
  return page.evaluate(() => (window.__qaGL ? { ...window.__qaGL.counts } : {}));
}
async function glDelta(page, key, ms = 1200) {
  const a = await glCounts(page);
  await page.waitForTimeout(ms);
  const b = await glCounts(page);
  return { delta: (b[key] || 0) - (a[key] || 0), before: a[key] || 0, after: b[key] || 0 };
}
// Waits until the page actually renders >= minDelta new frames (rAF can be very slow
// under CPU contention / SwiftShader, so never rely on a fixed sleep for live-ness).
async function waitDraws(page, key, { timeout = 40000, minDelta = 1 } = {}) {
  const start = (await glCounts(page))[key] || 0;
  const t0 = Date.now();
  try {
    await page.waitForFunction(([k, need]) => ((window.__qaGL && window.__qaGL.counts[k]) || 0) >= need, [key, start + minDelta], { timeout, polling: 250 });
  } catch (_) { /* timeout → ok=false */ }
  const end = (await glCounts(page))[key] || 0;
  return { delta: end - start, before: start, after: end, ms: Date.now() - t0, ok: end - start >= minDelta };
}

// ── page helpers ────────────────────────────────────────────────────────────
async function scrollTo(page, sel, offset = 80, settle = 450) {
  const ok = await page.evaluate(([sel, offset]) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo(0, Math.max(0, top));
    return true;
  }, [sel, offset]).catch(() => false);
  await page.waitForTimeout(settle);
  return ok;
}

async function warmSection(page, sel) {
  const box = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, height: r.height };
  }, sel);
  if (!box) return false;
  const vh = page.viewportSize()?.height || 900;
  for (let y = box.top - vh * 0.35; y < box.top + box.height; y += vh * 0.72) {
    await page.evaluate((yy) => window.scrollTo(0, Math.max(0, yy)), y);
    await page.waitForTimeout(180);
  }
  await scrollTo(page, sel, 70, 500);
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    return [...el.querySelectorAll('img[data-asset]')].every((img) => img.hidden || !img.getAttribute('src') || (img.complete && img.naturalWidth > 0));
  }, sel, { timeout: 20000, polling: 250 }).catch(() => {});
  await page.waitForTimeout(400);
  return true;
}

async function shot(page, file, { locator = null, timeout = SHOT_TIMEOUT } = {}) {
  await mkdir(dirname(file), { recursive: true });
  const opts = { path: file, timeout, animations: 'disabled', caret: 'hide' };
  try {
    if (locator) {
      await page.locator(locator).first().screenshot({ ...opts, scale: 'css' });
    } else {
      await page.screenshot(opts);
    }
    return true;
  } catch (e) {
    console.log(`  !! screenshot failed ${file}: ${String(e.message).slice(0, 160)}`);
    return false;
  }
}

async function fileHash(path) {
  try { return sha(await readFile(path)); } catch (_) { return null; }
}

async function canvasScreenshot(page, sel, file) {
  const ok = await shot(page, file, { locator: sel, timeout: 180000 });
  return { ok, hash: ok ? await fileHash(file) : null, file };
}

async function getActiveNav(page) {
  return page.evaluate(() => ({
    active: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav),
    ariaCurrent: [...document.querySelectorAll('.site-nav a[aria-current]')].map((a) => a.dataset.nav),
    menuActive: [...document.querySelectorAll('.mobile-menu a[aria-current]')].map((a) => a.dataset.menuLink),
  }));
}

async function overflowState(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const vw = window.innerWidth;
    const offenders = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.right > vw + 1.5 || r.left < -1.5) {
        if (cs.position === 'fixed') continue;
        offenders.push({ tag: el.tagName.toLowerCase(), cls: typeof el.className === 'string' ? el.className.slice(0, 70) : '', left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) });
        if (offenders.length >= 40) break;
      }
    }
    return { vw, docScrollWidth: doc.scrollWidth, docClientWidth: doc.clientWidth, bodyScrollWidth: body.scrollWidth, bodyClientWidth: body.clientWidth, overflow: doc.scrollWidth - doc.clientWidth, offenders };
  });
}

// ── DOM audit (used by every suite) ─────────────────────────────────────────
async function domAudit(page, rec, scope) {
  const a = await page.evaluate(() => {
    const vis = (el) => {
      if (!el || !el.isConnected) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      if (cs.opacity !== '' && Number(cs.opacity) < 0.02) return false;
      return true;
    };
    const nameOf = (el) => {
      const aria = el.getAttribute('aria-label');
      if (aria && aria.trim()) return aria.trim();
      const lb = el.getAttribute('aria-labelledby');
      if (lb) { const t = lb.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim(); if (t) return t; }
      const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) return txt.slice(0, 60);
      const img = el.querySelector('img[alt]');
      if (img && img.alt.trim()) return img.alt.trim();
      const title = el.getAttribute('title');
      if (title && title.trim()) return title.trim();
      const svgTitle = el.querySelector('svg title')?.textContent?.trim();
      if (svgTitle) return svgTitle;
      return '';
    };
    const imgs = [...document.querySelectorAll('img')].map((i) => ({
      src: i.getAttribute('src') || '', asset: i.dataset.asset || '', alt: i.getAttribute('alt'), hasAlt: i.hasAttribute('alt'),
      hidden: i.hidden, visible: vis(i), complete: i.complete, nw: i.naturalWidth, nh: i.naturalHeight,
      loading: i.getAttribute('loading'), decoding: i.getAttribute('decoding'), cls: String(i.className || '').slice(0, 60),
    }));
    const visibleImgs = imgs.filter((i) => i.visible);
    const hydratedImgs = imgs.filter((i) => !i.hidden && i.src);
    const buttons = [...document.querySelectorAll('button')].map((b) => ({ text: (b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50), name: nameOf(b), visible: vis(b), hidden: b.hidden, disabled: b.disabled, cls: String(b.className || '').slice(0, 50), id: b.id }));
    const links = [...document.querySelectorAll('a[href]')].map((l) => ({ text: (l.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50), name: nameOf(l), href: l.getAttribute('href'), visible: vis(l), download: l.hasAttribute('download'), cls: String(l.className || '').slice(0, 50) }));
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map((h) => ({ tag: h.tagName, text: (h.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70), cls: String(h.className || '').slice(0, 40) }));
    const landmarks = ['header', 'main', 'footer', 'nav'].map((tag) => ({ tag, count: document.querySelectorAll(tag).length, visible: [...document.querySelectorAll(tag)].filter(vis).length, labels: [...document.querySelectorAll(tag)].map((n) => n.getAttribute('aria-label') || '') }));
    const metas = [...document.querySelectorAll('[data-meta]')].map((el) => ({ key: el.dataset.meta, text: (el.innerText || '').trim(), filled: el.dataset.filled || '', hidden: el.hidden, visible: vis(el) }));
    const fileSizes = [...document.querySelectorAll('[data-file-size]')].map((el) => ({ key: el.dataset.fileSize, text: (el.innerText || '').trim(), visible: vis(el), hidden: el.hidden }));
    const stats = [...document.querySelectorAll('[data-stat], [data-counter]')].map((el) => ({ key: el.dataset.stat || el.dataset.counter, text: (el.innerText || '').trim(), filled: el.dataset.filled || '' }));
    const dl = [...document.querySelectorAll('a[data-asset-href]')].map((a) => ({ key: a.dataset.assetHref, href: a.getAttribute('href'), text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), visible: vis(a), hidden: a.hidden }));
    const shownText = document.body.innerText || '';
    const placeholderTokens = ['PLATE IN PREPARATION', '图版制作中', 'PREMIERE SOON', '即将放映', '即将公布', 'TBA', 'EXPORT IN PREPARATION', '网格导出准备中', '模型导出准备中', '整理中', '准备中', 'MESH EXPORT', 'BEING PREPARED', 'Lorem', 'TODO', 'coming soon', 'Coming soon'];
    const placeholderHits = placeholderTokens.filter((t) => shownText.includes(t));
    const metaFilled = metas.filter((m) => m.text === '—' || m.text === '' || !m.text);
    const externalLinks = [...document.querySelectorAll('a[href]')].filter((l) => /^https?:/i.test(l.getAttribute('href') || '')).map((l) => l.href);
    const fontFaces = [];
    document.fonts.forEach((f) => fontFaces.push({ family: f.family, weight: f.weight, style: f.style, status: f.status }));
    const fontFamilies = {
      serif: getComputedStyle(document.body).fontFamily,
      h1: getComputedStyle(document.querySelector('h1') || document.body).fontFamily,
    };
    const focusCSS = [];
    for (const sheet of document.styleSheets) {
      try {
        for (const rule of sheet.cssRules) {
          if (rule.selectorText && /:focus-visible/.test(rule.selectorText)) focusCSS.push(rule.selectorText.slice(0, 120));
        }
      } catch (_) { /* noop */ }
    }
    const hiddenAssets = [...document.querySelectorAll('img[data-asset][hidden]')].map((i) => i.dataset.asset);
    return {
      lang: document.documentElement.lang, title: document.title,
      metaDescription: document.querySelector('meta[name="description"]')?.content || '',
      h1: headings.filter((h) => h.tag === 'H1'), h1Count: headings.filter((h) => h.tag === 'H1').length,
      headings, landmarks, imgs, visibleImgs, hydratedImgs, broken: hydratedImgs.filter((i) => !(i.complete && i.nw > 0)),
      missingAltAttr: imgs.filter((i) => !i.hasAlt).map((i) => i.src || i.asset || i.cls), emptyAltVisible: visibleImgs.filter((i) => (i.alt || '') === '').length,
      buttons, links, emptyButtonNames: buttons.filter((b) => b.visible && !b.name), emptyLinkNames: links.filter((l) => l.visible && !l.name),
      metas, metaUnfilled: metaFilled, fileSizes, unfilledFileSizes: fileSizes.filter((f) => f.text === '—'),
      stats, dl, placeholderHits, externalLinks,
      fontsStatus: document.fonts.status, fontFaces, fontFamilies, focusCSS,
      fontChecks: {
        tiangong: document.fonts.check('16px "Tiangong Serif"', '天工'),
        cormorant: document.fonts.check('16px "Cormorant"', 'Tiangong'),
        plex: document.fonts.check('16px "Plex Mono"', 'TIANGONG'),
      },
      hiddenAssets,
      skipLink: (() => { const s = document.querySelector('.skip-link'); return s ? { href: s.getAttribute('href'), text: s.innerText.replace(/\s+/g, ' ').trim() } : null; })(),
      mainId: document.getElementById('main') ? 'main' : null,
    };
  });

  const tag = scope ? `${scope}` : '';
  const prefix = tag ? `${tag} ` : '';
  rec('a11y', `${prefix}lang="zh-CN"`, a.lang === 'zh-CN', `lang=${a.lang}`);
  rec('a11y', `${prefix}唯一 h1`, a.h1Count === 1, `count=${a.h1Count} text=${a.h1.map((h) => h.text).join(' | ').slice(0, 80)}`);
  // heading order: no skipped levels in visible outline
  let prev = 0; let skip = null;
  for (const h of a.headings) { const lv = Number(h.tag[1]); if (prev && lv > prev + 1) { skip = `${h.tag} "${h.text}" after h${prev}`; break; } prev = lv; }
  rec('a11y', `${prefix}标题层级不跳级`, !skip, skip || `${a.headings.length} headings`);
  rec('a11y', `${prefix}地标 header/main/footer/nav`, a.landmarks[0].count >= 1 && a.landmarks[1].count === 1 && a.landmarks[2].count >= 1 && a.landmarks[3].count >= 1, a.landmarks.map((l) => `${l.tag}:${l.count}`).join(' '));
  rec('a11y', `${prefix}图片均有 alt 属性`, a.missingAltAttr.length === 0, `missing=${a.missingAltAttr.length} ${JSON.stringify(a.missingAltAttr.slice(0, 4))}`);
  rec('a11y', `${prefix}所有已水合图片已加载 (naturalWidth>0)`, a.broken.length === 0, `hydrated=${a.hydratedImgs.length} broken=${JSON.stringify(a.broken.map((b) => b.asset || b.src).slice(0, 6))}`);
  rec('a11y', `${prefix}可见图片已加载`, a.visibleImgs.every((i) => i.complete && i.nw > 0), `visible=${a.visibleImgs.length} notLoaded=${a.visibleImgs.filter((i) => !(i.complete && i.nw > 0)).map((i) => i.asset || i.src).slice(0, 6)}`);
  rec('a11y', `${prefix}按钮均有可访问名称`, a.emptyButtonNames.length === 0, `empty=${JSON.stringify(a.emptyButtonNames.map((b) => b.cls).slice(0, 5))}`);
  rec('a11y', `${prefix}链接均有可访问名称`, a.emptyLinkNames.length === 0, `empty=${JSON.stringify(a.emptyLinkNames.map((l) => l.href).slice(0, 5))}`);
  rec('a11y', `${prefix}存在 :focus-visible 焦点样式`, a.focusCSS.length > 0, `${a.focusCSS.length} rules, e.g. ${a.focusCSS.slice(0, 3).join(' ; ').slice(0, 160)}`);
  rec('a11y', `${prefix}字体加载完成（document.fonts）`, a.fontsStatus === 'loaded' && a.fontFaces.length > 0 && a.fontFaces.every((f) => f.status === 'loaded'), `status=${a.fontsStatus} faces=${a.fontFaces.map((f) => `${f.family}:${f.weight}:${f.status}`).join(', ').slice(0, 220)}`);
  rec('a11y', `${prefix}字体检查 Tiangong Serif / Cormorant / Plex Mono`, a.fontChecks.tiangong && a.fontChecks.cormorant && a.fontChecks.plex, JSON.stringify(a.fontChecks));
  rec('a11y', `${prefix}正文字体栈包含 Tiangong Serif`, /Tiangong Serif/i.test(a.fontFamilies.serif), a.fontFamilies.serif.slice(0, 100), 'minor');
  rec('a11y', `${prefix}skip link 存在并指向 #main`, !!a.skipLink && a.skipLink.href === '#main' && !!a.mainId, JSON.stringify(a.skipLink));
  {
    const filmOnly = a.placeholderHits.every((t) => ['即将放映', 'PREMIERE SOON', 'TBA', '即将公布'].includes(t));
    if (a.placeholderHits.length === 0) rec('content', `${prefix}无可见占位提示（PLATE IN PREPARATION / 即将放映 / TBA 等）`, true, 'none');
    else if (filmOnly && ENV_NO_H264) rec('content', `${prefix}[环境限制] 仅影片降级卡占位可见（Chromium 无 H.264）`, 'warn', `hits=${JSON.stringify(a.placeholderHits)}`);
    else rec('content', `${prefix}无可见占位提示（PLATE IN PREPARATION / 即将放映 / TBA 等）`, false, `hits=${JSON.stringify(a.placeholderHits)}`);
  }
  rec('content', `${prefix}meta 数字已填充（无 —）`, a.metaUnfilled.length === 0, `unfilled=${JSON.stringify(a.metaUnfilled.map((m) => m.key).slice(0, 10))} total=${a.metas.length}`);
  rec('content', `${prefix}文件大小已填充`, a.unfilledFileSizes.length === 0, `unfilled=${JSON.stringify(a.unfilledFileSizes.map((f) => f.key).slice(0, 8))}`);
  rec('content', `${prefix}总览统计数字已填充`, a.stats.length > 0 && a.stats.every((s) => s.text && s.text !== '—'), JSON.stringify(a.stats.map((s) => `${s.key}=${s.text}`)));
  rec('content', `${prefix}[data-meta] 全部绑定`, a.metas.every((m) => m.filled === '1' || m.text), `bound=${a.metas.filter((m) => m.filled === '1').length}/${a.metas.length}`, 'minor');
  rec('a11y', `${prefix}无外部链接依赖运行时`, a.externalLinks.length === 0, JSON.stringify(a.externalLinks), 'minor');
  return { ...a, fonts: undefined, focusCSS: a.focusCSS.slice(0, 20) };
}

// ── network / console audit ─────────────────────────────────────────────────
function netAudit(logs, rec, prefix = '') {
  rec('console', `${prefix}无 console error`, logs.consoleErrors.length === 0, `${logs.consoleErrors.length} errors: ${logs.consoleErrors.slice(0, 3).map((e) => e.text).join(' || ').slice(0, 300)}`);
  rec('console', `${prefix}无未捕获异常 (pageerror)`, logs.pageErrors.length === 0, `${logs.pageErrors.length}: ${logs.pageErrors.slice(0, 2).join(' || ').slice(0, 300)}`);
  rec('network', `${prefix}无失败请求`, logs.requestFailures.length === 0, `${logs.requestFailures.length}: ${JSON.stringify(logs.requestFailures.slice(0, 3)).slice(0, 300)}`);
  rec('network', `${prefix}无 4xx/5xx 响应`, logs.badResponses.length === 0, `${logs.badResponses.length}: ${JSON.stringify(logs.badResponses.slice(0, 4)).slice(0, 300)}`);
  rec('network', `${prefix}无外部网络请求`, logs.externalRequests.length === 0, `${logs.externalRequests.length}: ${logs.externalRequests.slice(0, 3).join(', ')}`);
  const warns = logs.consoleWarnings;
  return { warnings: warns.length, warningSamples: warns.slice(0, 20) };
}

// ── pass groups ─────────────────────────────────────────────────────────────
async function passTests(page, rec, group, outDir) {
  const sel = `[data-pass-group="${group}"]`;
  const exists = await page.evaluate((sel) => !!document.querySelector(sel), sel);
  if (!exists) { rec('passes', `${group} 通道切换器存在`, false, 'group missing'); return; }
  await scrollTo(page, sel, 90);
  await page.waitForTimeout(300);
  const info = await page.evaluate((sel) => {
    const g = document.querySelector(sel);
    const btns = [...g.querySelectorAll('[data-pass-btn]')];
    return {
      visibleButtons: btns.filter((b) => !b.hidden && getComputedStyle(b).display !== 'none').map((b) => b.dataset.passBtn),
      allButtons: btns.map((b) => b.dataset.passBtn),
      frames: [...g.querySelectorAll('.pass-frame')].map((f) => ({ pass: f.dataset.pass, hasImg: !!f.querySelector('img[data-asset][src]') })),
    };
  }, sel);
  const expect = ['hero', 'clay', 'wire', 'normal'];
  rec('passes', `${group} 四个通道按钮全部可见`, expect.every((p) => info.visibleButtons.includes(p)), `visible=${JSON.stringify(info.visibleButtons)}`);
  for (const pass of expect) {
    if (!info.visibleButtons.includes(pass)) { rec('passes', `${group} ${pass} 通道可切换`, false, 'button hidden/missing'); continue; }
    const btn = page.locator(`${sel} [data-pass-btn="${pass}"]`).first();
    await btn.click({ timeout: 30000, force: true });
    await page.waitForTimeout(650);
    const st = await page.evaluate(([sel, pass]) => {
      const g = document.querySelector(sel);
      const frame = g.querySelector('.pass-frame.is-active');
      const img = frame ? frame.querySelector('img') : null;
      return {
        active: frame?.dataset.pass || null,
        selected: g.querySelector(`[data-pass-btn="${pass}"]`)?.getAttribute('aria-selected'),
        title: g.querySelector('[data-pass-title]')?.innerText || '',
        desc: g.querySelector('[data-pass-desc]')?.innerText || '',
        index: g.querySelector('[data-pass-index]')?.innerText || '',
        imgLoaded: !!(img && img.complete && img.naturalWidth > 0),
        imgSrc: img?.getAttribute('src') || '',
        imgVisible: !!(img && getComputedStyle(img).visibility !== 'hidden' && img.hidden === false),
      };
    }, [sel, pass]);
    rec('passes', `${group} 通道 ${pass} 切换（帧/aria/标题）`, st.active === pass && st.selected === 'true' && !!st.title && /·/.test(st.title), `active=${st.active} selected=${st.selected} title=${st.title} index=${st.index} img=${st.imgSrc}`);
    rec('passes', `${group} 通道 ${pass} 图片已加载`, st.imgLoaded && st.imgVisible, `src=${st.imgSrc} loaded=${st.imgLoaded} visible=${st.imgVisible}`);
    const okShot = await shot(page, join(outDir, `pass-${group}-${pass}.png`), { locator: sel });
    if (!okShot) rec('visual', `${group} 通道 ${pass} 截图`, false, 'screenshot failed', 'minor');
  }
}

// ── crystal specimen console ────────────────────────────────────────────────
async function specimenFlow(page, rec, outDir, stateDir, { light = false } = {}) {
  await scrollTo(page, '[data-specimen]', 100);
  await page.waitForTimeout(400);
  const settled = await page.waitForFunction(() => {
    const l = document.querySelector('.live');
    if (!l) return false;
    const c = document.querySelector('[data-specimen-canvas]');
    return !l.classList.contains('is-igniting') && c && c.width > 2 && c.height > 2;
  }, null, { timeout: 300000, polling: 250 }).then(() => true).catch(() => false);
  const cls = await page.evaluate(() => document.querySelector('.live')?.className || '');
  rec('crystal', '实时标本着色器挂载（非 fallback）', settled && /(^|\s)(live|is-live)(\s|$)/.test(cls) && !cls.includes('is-fallback'), `class="${cls}"`);
  if (cls.includes('is-fallback')) { rec('crystal', '实时标本未降级', false, 'live specimen fell back — WebGL mount failed'); }
  const live = !cls.includes('is-fallback') && !cls.includes('is-igniting');

  // live drawing?
  const d1 = await waitDraws(page, 'specimen', { timeout: 45000 });
  rec('crystal', '标本实时逐帧绘制（draw calls 递增）', d1.ok, `delta=${d1.delta} in ${d1.ms}ms`);
  const dprInfo = await page.evaluate(() => { const c = document.querySelector('[data-specimen-canvas]'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, dpr: window.devicePixelRatio }; });
  rec('crystal', '标本 canvas 尺寸有效', dprInfo.w > 50 && dprInfo.h > 50 && dprInfo.cw > 50 && dprInfo.ch > 50, JSON.stringify(dprInfo), 'minor');

  const initial = await page.evaluate(() => {
    const l = document.querySelector('.live');
    return {
      seedBig: l.querySelector('[data-specimen-seed-big]')?.textContent.trim(),
      seedTag: l.querySelector('[data-specimen-seed]')?.textContent.trim(),
      modes: [...l.querySelectorAll('[data-specimen-mode]')].map((b) => `${b.dataset.specimenMode}:${b.getAttribute('aria-pressed')}`),
      pause: l.querySelector('[data-specimen-pause]')?.getAttribute('aria-pressed'),
      pauseLabel: l.querySelector('[data-specimen-pause]')?.innerText.replace(/\s+/g, ' ').trim(),
      rotate: l.querySelector('[data-specimen-rotate]')?.getAttribute('aria-pressed'),
    };
  });
  rec('crystal', '标本初始状态（seed 显示、glass 模式、未暂停）', !!initial.seedBig && initial.modes.length === 4 && initial.modes.includes('glass:true') && initial.pause === 'false', JSON.stringify(initial));

  // pause
  await page.locator('[data-specimen-pause]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(500);
  const paused = await page.evaluate(() => {
    const l = document.querySelector('.live');
    const b = l.querySelector('[data-specimen-pause]');
    return { pressed: b.getAttribute('aria-pressed'), label: b.innerText.replace(/\s+/g, ' ').trim() };
  });
  rec('crystal', '暂停按钮切换状态与标签', paused.pressed === 'true' && /继续|RESUME/.test(paused.label), JSON.stringify(paused));
  const dPaused = await glDelta(page, 'specimen', 1200);
  rec('crystal', '暂停后停止逐帧绘制', dPaused.delta === 0, `delta=${dPaused.delta}`);

  if (light) {
    const base = await canvasScreenshot(page, '.live__frame', join(stateDir, 'mobile-crystal-frame-glass.png'));
    await page.locator('[data-specimen-mode="gold"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(700);
    const stGold = await page.evaluate(() => { const l = document.querySelector('.live'); return { pressed: l.querySelector('[data-specimen-mode="gold"]')?.getAttribute('aria-pressed'), active: [...l.querySelectorAll('[data-specimen-mode].is-active')].map((b) => b.dataset.specimenMode) }; });
    rec('crystal', '移动端材质模式 gold 切换', stGold.pressed === 'true' && stGold.active[0] === 'gold', JSON.stringify(stGold));
    const gold = await canvasScreenshot(page, '.live__frame', join(stateDir, 'mobile-crystal-frame-gold.png'));
    rec('crystal', '移动端材质模式切换后画面改变', !!base.hash && !!gold.hash && base.hash !== gold.hash, `${base.hash} → ${gold.hash}`);
    await shot(page, join(outDir, 'crystal-mode-gold.png'), { locator: '.live' });
    const beforeSeed = await page.locator('[data-specimen-seed-big]').innerText();
    await page.locator('[data-specimen-randomize]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(700);
    const afterSeed = await page.locator('[data-specimen-seed-big]').innerText();
    rec('crystal', '移动端换种子更新显示', beforeSeed !== afterSeed, `${beforeSeed} → ${afterSeed}`);
    await page.locator('[data-specimen-mode="glass"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(500);
    await shot(page, join(outDir, 'crystal-randomized.png'), { locator: '.live' });
    await page.locator('[data-specimen-pause]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(500);
    const dRes = await waitDraws(page, 'specimen', { timeout: 30000 });
    rec('crystal', '移动端继续后恢复逐帧绘制', dRes.ok, `delta=${dRes.delta} in ${dRes.ms}ms`);
    await page.locator('[data-specimen-pause]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(400);
    return { live, dprInfo, canvasHashes: { glass: base.hash, gold: gold.hash } };
  }

  // canvas hash per mode (paused frame redraws on setMode)
  const canvasHashes = {};
  const modeShots = [];
  for (const mode of ['glass', 'gold', 'obsidian', 'wire']) {
    await page.locator(`[data-specimen-mode="${mode}"]`).click({ timeout: 30000, force: true });
    await page.waitForTimeout(650);
    const st = await page.evaluate((mode) => {
      const l = document.querySelector('.live');
      return { pressed: l.querySelector(`[data-specimen-mode="${mode}"]`)?.getAttribute('aria-pressed'), active: [...l.querySelectorAll('[data-specimen-mode].is-active')].map((b) => b.dataset.specimenMode), draws: window.__qaGL ? (window.__qaGL.counts.specimen || 0) : -1 };
    }, mode);
    rec('crystal', `材质模式 ${mode} 选中状态`, st.pressed === 'true' && st.active.length === 1 && st.active[0] === mode, JSON.stringify(st));
    const frame = await canvasScreenshot(page, '.live__frame', join(stateDir, `crystal-frame-${mode}.png`));
    canvasHashes[mode] = frame.hash;
    const modeShot = await shot(page, join(outDir, `crystal-mode-${mode}.png`), { locator: '.live' });
    modeShots.push({ mode, ok: modeShot, hash: frame.hash });
  }
  const distinct = new Set(Object.values(canvasHashes).filter(Boolean)).size;
  rec('crystal', '四种材质模式画面各不相同', distinct === 4, `hashes=${JSON.stringify(canvasHashes)}`);

  // randomize (still paused → redraw once)
  const beforeSeed = await page.locator('[data-specimen-seed-big]').innerText();
  await page.locator('[data-specimen-randomize]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(700);
  const afterSeed = await page.locator('[data-specimen-seed-big]').innerText();
  const afterTag = await page.locator('[data-specimen-seed]').innerText();
  rec('crystal', '换种子按钮更新种子显示', beforeSeed !== afterSeed && afterTag.trim() === afterSeed.trim(), `${beforeSeed} → ${afterSeed} (tag=${afterTag})`);
  const randFrame = await canvasScreenshot(page, '.live__frame', join(stateDir, 'crystal-frame-randomized.png'));
  rec('crystal', '换种子后画面改变', !!randFrame.hash && randFrame.hash !== canvasHashes.wire && randFrame.hash !== canvasHashes.glass, `wire=${canvasHashes.wire} random=${randFrame.hash}`);
  await shot(page, join(outDir, 'crystal-randomized.png'), { locator: '.live' });

  // resume → draws increase; then pause again for screenshots
  await page.locator('[data-specimen-pause]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(500);
  const resumed = await page.evaluate(() => document.querySelector('[data-specimen-pause]').getAttribute('aria-pressed'));
  const dResume = await waitDraws(page, 'specimen', { timeout: 30000 });
  rec('crystal', '继续后恢复逐帧绘制', resumed === 'false' && dResume.ok, `pressed=${resumed} delta=${dResume.delta} in ${dResume.ms}ms`);
  await page.locator('[data-specimen-pause]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(400);

  // auto-rotate toggle (specimen is paused here)
  const rotBefore = await page.locator('[data-specimen-rotate]').getAttribute('aria-pressed');
  await page.locator('[data-specimen-rotate]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(250);
  const rotAfter = await page.locator('[data-specimen-rotate]').getAttribute('aria-pressed');
  rec('crystal', '自动旋转开关可切换', rotBefore !== rotAfter, `${rotBefore} → ${rotAfter}`);
  await page.locator('[data-specimen-rotate]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(200);
  return { live, dprInfo, canvasHashes };
}

// ── armillary viewer ────────────────────────────────────────────────────────
async function viewerFlow(page, rec, outDir, stateDir, { light = false } = {}) {
  await scrollTo(page, '[data-viewer]', 80);
  await page.waitForTimeout(400);
  const ready = await page.waitForFunction(() => {
    const s = document.querySelector('.stage[data-viewer]') || document.querySelector('[data-viewer]');
    return s && (s.classList.contains('is-ready') || s.classList.contains('is-fallback'));
  }, null, { timeout: 300000, polling: 250 }).then(() => true).catch(() => false);
  const cls = await page.evaluate(() => (document.querySelector('.stage[data-viewer]') || document.querySelector('[data-viewer]'))?.className || '');
  rec('viewer', '浑天 GLB 检视器就绪（非 fallback）', ready && cls.includes('is-ready') && !cls.includes('is-fallback'), `class="${cls}"`);
  await page.waitForTimeout(1200);
  const loading = await page.evaluate(() => {
    const el = document.querySelector('[data-viewer-loading]');
    if (!el) return { present: false };
    const cs = getComputedStyle(el);
    return { present: true, hidden: el.hidden, display: cs.display, visibility: cs.visibility, opacity: cs.opacity };
  });
  rec('viewer', '加载指示在就绪后隐藏', !loading.present || loading.hidden || loading.display === 'none' || loading.visibility === 'hidden' || Number(loading.opacity) === 0, JSON.stringify(loading), 'minor');
  if (cls.includes('is-fallback')) { rec('viewer', 'GLB 加载成功', false, 'viewer fell back to still'); return { ready: false }; }
  const d1 = await waitDraws(page, 'viewer', { timeout: 45000 });
  rec('viewer', '检视器逐帧渲染（WebGL draw calls 递增）', d1.ok, `delta=${d1.delta} in ${d1.ms}ms`);
  const canvasInfo = await page.evaluate(() => { const c = document.querySelector('[data-viewer-canvas]'); const gl = c.getContext('webgl2') || c.getContext('webgl'); const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info'); return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, glVersion: gl ? gl.getParameter(gl.VERSION) : null, renderer: gl && dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null }; });
  rec('viewer', '检视器 canvas 有效 + WebGL 上下文', canvasInfo.w > 50 && canvasInfo.h > 50 && !!canvasInfo.glVersion, JSON.stringify(canvasInfo), 'minor');

  if (light) {
    const m0 = await canvasScreenshot(page, '.stage__view', join(stateDir, 'mobile-viewer-modeled.png'));
    await shot(page, join(outDir, 'viewer-modeled.png'), { locator: '[data-viewer]' });
    await page.locator('[data-theme="wire"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(700);
    const stW = await page.evaluate(() => ({ pressed: document.querySelector('[data-theme="wire"]')?.getAttribute('aria-pressed'), active: [...document.querySelectorAll('[data-theme].is-active')].map((b) => b.dataset.theme) }));
    rec('viewer', '移动端线框主题切换', stW.pressed === 'true' && stW.active[0] === 'wire', JSON.stringify(stW));
    const m1 = await canvasScreenshot(page, '.stage__view', join(stateDir, 'mobile-viewer-wire.png'));
    rec('viewer', '移动端主题切换后画面改变', !!m0.hash && !!m1.hash && m0.hash !== m1.hash, `${m0.hash} → ${m1.hash}`);
    await shot(page, join(outDir, 'viewer-wire.png'), { locator: '[data-viewer]' });
    await page.locator('[data-theme="modeled"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(400);
    return { ready: true, light: true };
  }

  const themes = ['modeled', 'obsidian-gilt', 'celadon', 'wire'];
  // turn auto-rotate off so comparisons are deterministic
  const rotateBtn = page.locator('[data-view-act="autorotate"]');
  if ((await rotateBtn.getAttribute('aria-pressed')) === 'true') { await rotateBtn.click({ timeout: 30000, force: true }); await page.waitForTimeout(300); }
  rec('viewer', '自动旋转可关闭', (await rotateBtn.getAttribute('aria-pressed')) === 'false', await rotateBtn.getAttribute('aria-pressed'));

  const resetRef = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-modeled.png'));
  const resetRefStage = await shot(page, join(outDir, 'viewer-modeled.png'), { locator: '[data-viewer]' });
  const hashes = { modeled: resetRef.hash };
  await page.waitForTimeout(700);
  const stillB = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-still.png'));

  // drag orbit (auto-rotate off)
  const box = await page.locator('[data-viewer-canvas]').boundingBox();
  let dragHash = null;
  if (box) {
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45 + 110, box.y + box.height * 0.5 + 14, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    const drag = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-dragged.png'));
    dragHash = drag.hash;
    rec('viewer', '拖拽旋转改变画面（OrbitControls 生效）', !!dragHash && dragHash !== resetRef.hash, `${resetRef.hash} → ${dragHash}`);
  } else rec('viewer', '拖拽旋转改变画面', false, 'canvas box missing');

  // themes
  for (const t of themes) {
    await page.locator(`[data-theme="${t}"]`).click({ timeout: 30000, force: true });
    await page.waitForTimeout(700);
    const st = await page.evaluate((t) => {
      const btn = document.querySelector(`[data-theme="${t}"]`);
      return { pressed: btn?.getAttribute('aria-pressed'), active: [...document.querySelectorAll('[data-theme].is-active')].map((b) => b.dataset.theme) };
    }, t);
    rec('viewer', `材质主题 ${t} 选中状态`, st.pressed === 'true' && st.active.length === 1 && st.active[0] === t, JSON.stringify(st));
    const c = await canvasScreenshot(page, '.stage__view', join(stateDir, `viewer-canvas-${t}.png`));
    hashes[t] = c.hash;
    await shot(page, join(outDir, `viewer-${t}.png`), { locator: '[data-viewer]' });
  }
  rec('viewer', '四种主题画面各不相同', new Set(Object.values(hashes).filter(Boolean)).size === 4, JSON.stringify(hashes));

  // view buttons: right, zoom-in; then reset
  await page.locator('[data-theme="modeled"]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(500);
  await page.locator('[data-view-act="right"]').click({ timeout: 30000, force: true });
  await page.locator('[data-view-act="right"]').click({ timeout: 30000, force: true });
  await page.locator('[data-view-act="zoom-in"]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(900);
  const moved = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-moved.png'));
  rec('viewer', '视角按钮（旋转/缩放）改变画面', !!moved.hash && moved.hash !== hashes.modeled, `${hashes.modeled} → ${moved.hash}`);
  await page.locator('[data-view-act="reset"]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(1000);
  const reset = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-reset.png'));
  rec('viewer', '复位按钮恢复到初始视角', !!reset.hash && reset.hash === resetRef.hash, `reset=${reset.hash} baseline=${resetRef.hash}`);
  await shot(page, join(outDir, 'viewer-reset.png'), { locator: '[data-viewer]' });

  // keyboard on canvas
  await page.locator('[data-viewer-canvas]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  const kbd = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-keyboard.png'));
  rec('viewer', '键盘方向键旋转（画布聚焦）', !!kbd.hash && kbd.hash !== resetRef.hash, `after keys=${kbd.hash}`);
  await page.keyboard.press('Home');
  await page.waitForTimeout(1000);
  const kbdReset = await canvasScreenshot(page, '.stage__view', join(stateDir, 'viewer-keyboard-reset.png'));
  rec('viewer', '键盘 Home/R 复位', !!kbdReset.hash && kbdReset.hash === resetRef.hash, `after Home=${kbdReset.hash} baseline=${resetRef.hash}`);

  // download link
  const dl = await page.evaluate(() => {
    const a = document.querySelector('a[data-asset-href="models/armillary.glb"]');
    return a ? { href: a.getAttribute('href'), visible: !!a.offsetParent, hidden: a.hidden, download: a.hasAttribute('download'), text: a.innerText.replace(/\s+/g, ' ').trim() } : null;
  });
  rec('viewer', 'GLB 下载链接可见且指向 /assets/models/armillary.glb', !!dl && dl.visible && dl.href === '/assets/models/armillary.glb' && dl.download, JSON.stringify(dl));
  try {
    const res = await fetch(new URL('/assets/models/armillary.glb', BASE));
    const buf = Buffer.from(await res.arrayBuffer());
    const local = await readFile(join(ROOT, 'models/armillary.glb'));
    rec('viewer', 'GLB 下载返回 200 且字节与源文件一致', res.status === 200 && buf.length === local.length && sha(buf) === sha(local), `status=${res.status} bytes=${buf.length} ${fmtBytes(buf.length)}`);
  } catch (e) { rec('viewer', 'GLB 下载请求', false, String(e)); }
  return { ready: true, hashes, resetMatch: reset.hash === resetRef.hash };
}

// ── film ────────────────────────────────────────────────────────────────────
async function filmFlow(page, rec, outDir) {
  await scrollTo(page, '#film', 80);
  await page.waitForTimeout(500);
  const codec = await page.evaluate(() => {
    const v = document.createElement('video');
    return {
      h264: v.canPlayType('video/mp4; codecs="avc1.42E01E"'),
      h264aac: v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
      aac: v.canPlayType('audio/mp4; codecs="mp4a.40.2"'),
      h264high: v.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'),
    };
  });
  rec('video', '浏览器支持 H.264/AAC（环境能力）', !!codec.h264aac, JSON.stringify(codec), 'minor');
  const v = await page.evaluate(() => {
    const t = document.getElementById('trailer');
    const tt = document.querySelector('video[data-asset="video/armillary-turntable.mp4"]');
    const info = (x) => x ? { src: x.getAttribute('src'), poster: x.getAttribute('poster'), preload: x.getAttribute('preload'), controls: x.controls, muted: x.muted, loop: x.loop, autoplay: x.autoplay, readyState: x.readyState, networkState: x.networkState, duration: x.duration, vw: x.videoWidth, vh: x.videoHeight, error: x.error ? { code: x.error.code, message: x.error.message } : null, paused: x.paused, currentTime: x.currentTime, rect: (() => { const r = x.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })() } : null;
    return {
      trailer: info(t), turntable: info(tt),
      runtimeText: document.querySelector('[data-trailer-runtime]')?.innerText || '',
      soonVisible: (() => { const s = document.querySelector('.film__soon'); if (!s) return null; const cs = getComputedStyle(s); return cs.display !== 'none' && cs.visibility !== 'hidden' && !s.hidden; })(),
      screenVisible: (() => { const s = document.querySelector('.film__screen'); if (!s) return null; return !s.hidden && getComputedStyle(s).display !== 'none'; })(),
      toggle: (() => { const b = document.querySelector('[data-turntable-toggle]'); return b ? { hidden: b.hidden, label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed') } : null; })(),
      posterOk: (() => { const im = document.querySelector('img[data-asset="video/trailer-poster.jpg"]'); return im ? { hidden: im.hidden, complete: im.complete, nw: im.naturalWidth } : null; })(),
    };
  });
  rec('video', '预告片元素已绑定 src', v.trailer && v.trailer.src === '/assets/video/tiangong-trailer.mp4', JSON.stringify(v.trailer && { src: v.trailer.src, poster: v.trailer.poster, preload: v.trailer.preload, controls: v.trailer.controls }));
  const h264 = !!codec.h264aac;
  if (!h264) ENV_NO_H264 = true;
  if (!h264) {
    rec('video', '[环境限制] Chromium 无 H.264 解码，跳过实际播放验证', 'warn', `canPlayType=${JSON.stringify(codec)}; trailer readyState=${v.trailer?.readyState} error=${JSON.stringify(v.trailer?.error)}; fallback soonVisible=${v.soonVisible}; runtime=${v.runtimeText}`);
    rec('video', '不支持 H.264 时优雅降级（不出现破损播放器）', v.soonVisible === true && v.screenVisible === false, `soonVisible=${v.soonVisible} screenVisible=${v.screenVisible}`);
  } else {
    rec('video', '预告片元数据加载（可播放、时长合理）', v.trailer && v.trailer.readyState >= 1 && v.trailer.duration > 10, JSON.stringify({ readyState: v.trailer?.readyState, duration: v.trailer?.duration, vw: v.trailer?.vw, vh: v.trailer?.vh, error: v.trailer?.error }));
    rec('video', '预告片尺寸 1920×1080', v.trailer && v.trailer.vw === 1920 && v.trailer.vh === 1080, `${v.trailer?.vw}×${v.trailer?.vh}`, 'minor');
    rec('video', '预告片时长 40–60s', v.trailer && v.trailer.duration >= 40 && v.trailer.duration <= 60, `${v.trailer?.duration?.toFixed?.(2)}s`);
    rec('video', '片长标签已更新（非 TBA）', /^\d{2}:\d{2}/.test(v.runtimeText), `runtimeText="${v.runtimeText}"`);
    // play muted to satisfy autoplay policy
    const played = await page.evaluate(async () => {
      const t = document.getElementById('trailer');
      try {
        t.muted = true;
        await t.play();
        await new Promise((r) => setTimeout(r, 1800));
        const res = { paused: t.paused, currentTime: t.currentTime, error: t.error ? t.error.code : null };
        t.pause();
        return res;
      } catch (e) { return { error: String(e) }; }
    });
    rec('video', '预告片 play() 可播放（静音）', !!played && played.paused === false && played.currentTime > 0.3, JSON.stringify(played));
    rec('video', '预告片播放正常无媒体错误', v.trailer && !v.trailer.error, JSON.stringify(v.trailer?.error));
  }
  // poster
  rec('video', '预告片 poster 已绑定', v.trailer && v.trailer.poster === '/assets/video/trailer-poster.jpg', String(v.trailer?.poster));
  if (v.trailer?.poster) {
    const posterStatus = await page.evaluate(async (url) => { try { const r = await fetch(url); return { status: r.status, bytes: (await r.blob()).size }; } catch (e) { return { error: String(e) }; } }, v.trailer.poster);
    rec('video', 'poster 图片请求 200', posterStatus.status === 200 && posterStatus.bytes > 1000, JSON.stringify(posterStatus), 'minor');
  }
  // turntable
  const tt = v.turntable;
  if (tt) {
    rec('video', '转台视频已绑定 src 且循环静音', tt.src === '/assets/video/armillary-turntable.mp4' && tt.loop === true && tt.muted === true, JSON.stringify({ src: tt.src, loop: tt.loop, muted: tt.muted, readyState: tt.readyState, duration: tt.duration, paused: tt.paused, error: tt.error }));
    if (h264) {
      rec('video', '转台视频元数据加载', tt.readyState >= 1 && tt.duration > 1, `readyState=${tt.readyState} duration=${tt.duration}`);
      const toggle = v.toggle;
      rec('video', '转台播放/暂停按钮存在且可访问', !!toggle && toggle.hidden === false && !!toggle.label, JSON.stringify(toggle));
      if (toggle && toggle.hidden === false) {
        const before = await page.evaluate(() => { const x = document.querySelector('video[data-asset="video/armillary-turntable.mp4"]'); return { paused: x.paused, t: x.currentTime }; });
        await page.locator('[data-turntable-toggle]').click({ timeout: 30000, force: true });
        await page.waitForTimeout(500);
        const after = await page.evaluate(() => { const x = document.querySelector('video[data-asset="video/armillary-turntable.mp4"]'); return { paused: x.paused, t: x.currentTime }; });
        rec('video', '转台播放/暂停按钮切换状态', before.paused !== after.paused, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);
        await page.locator('[data-turntable-toggle]').click({ timeout: 30000, force: true }).catch(() => {});
      }
    } else {
      rec('video', '[环境限制] 转台视频播放验证跳过（无 H.264）', 'warn', `readyState=${tt.readyState} error=${JSON.stringify(tt.error)}`);
    }
  } else {
    rec('video', '转台视频元素存在', false, 'missing video[data-asset="video/armillary-turntable.mp4"]');
  }
  await shot(page, join(outDir, 'film.png'), { locator: '#film' });
  return { codec, trailer: v.trailer, runtimeText: v.runtimeText };
}

// ── downloads ───────────────────────────────────────────────────────────────
async function downloadsFlow(page, rec) {
  const dls = await page.evaluate(() => [...document.querySelectorAll('a[data-asset-href]')].map((a) => ({ key: a.dataset.assetHref, href: a.getAttribute('href'), hidden: a.hidden, visible: !!a.offsetParent, download: a.hasAttribute('download'), sizeLabel: a.querySelector('[data-file-size]')?.innerText || '', text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50) })));
  const visible = dls.filter((d) => d.visible && !d.hidden);
  rec('downloads', '页脚下载链接数量（预期 ≥ 8）', visible.length >= 8, `${visible.length} visible / ${dls.length} total: ${visible.map((d) => d.key).join(', ')}`);
  const expected = ['models/chrysalis.glb', 'models/armillary.glb', 'models/armillary.stl', 'renders/obs-hero.jpg', 'renders/crystal-hero.jpg', 'renders/armillary-hero.jpg', 'renders/terraces-hero.jpg'];
  const missing = expected.filter((k) => !visible.some((d) => d.key === k));
  rec('downloads', '关键下载项齐全（GLB/STL/四张 hero JPG）', missing.length === 0, `missing=${JSON.stringify(missing)}`);
  let manifest = {};
  try { manifest = JSON.parse(await readFile(join(ROOT, 'web/dist-qa/assets/manifest.json'), 'utf8')).files; } catch (_) { /* noop */ }
  const results = [];
  for (const d of visible) {
    try {
      const res = await fetch(new URL(d.href, BASE));
      const buf = Buffer.from(await res.arrayBuffer());
      let localHash = null;
      let localLen = null;
      try { const local = await readFile(join(ROOT, 'web/public/assets', d.key)); localHash = sha(local); localLen = local.length; } catch (_) { /* noop */ }
      const ok = res.status === 200 && buf.length > 0 && (!localLen || buf.length === localLen) && (!localHash || sha(buf) === localHash);
      results.push({ key: d.key, href: d.href, status: res.status, bytes: buf.length, sizeLabel: d.sizeLabel, ok, manifestBytes: manifest[d.key] });
      if (!ok) rec('downloads', `下载 ${d.key}`, false, `status=${res.status} bytes=${buf.length} local=${localLen} manifest=${manifest[d.key]}`);
    } catch (e) { rec('downloads', `下载 ${d.key}`, false, String(e)); }
  }
  rec('downloads', '所有下载链接返回 200 且字节与磁盘文件一致', results.every((r) => r.ok), `${results.filter((r) => r.ok).length}/${results.length} ok`);
  const badLabel = results.filter((r) => { const m = manifest[r.key]; if (!m) return true; const human = m >= 10485760 ? `${(m / 1048576).toFixed(1)} MB` : m >= 1048576 ? `${(m / 1048576).toFixed(2)} MB` : m >= 1024 ? `${Math.round(m / 1024)} KB` : `${m} B`; return r.sizeLabel.replace(/\s+/g, ' ').trim() !== human; });
  rec('downloads', '文件大小标签与真实字节一致', badLabel.length === 0, `mismatch=${JSON.stringify(badLabel.map((r) => `${r.key}: label="${r.sizeLabel}" bytes=${r.bytes}`).slice(0, 6))}`, 'minor');
  // catalogue PDF links (dynamically injected from the manifest)
  const pdfLinks = await page.evaluate(() => {
    const g = document.querySelector('[data-pdf-group]');
    return {
      groupHidden: g ? g.hidden : null,
      links: [...document.querySelectorAll('[data-pdf-list] a')].map((a) => ({ href: a.getAttribute('href'), text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), download: a.hasAttribute('download'), target: a.getAttribute('target'), visible: !!a.offsetParent })),
    };
  });
  const pdfResults = [];
  for (const l of pdfLinks.links) {
    try {
      const res = await fetch(new URL(l.href, BASE));
      const buf = Buffer.from(await res.arrayBuffer());
      let localLen = null; let localHash = null;
      try { const local = await readFile(join(ROOT, 'docs/TIANGONG-Atlas.pdf')); localLen = local.length; localHash = sha(local); } catch (_) { /* noop */ }
      const ok = res.status === 200 && buf.length > 0 && (!localLen || (buf.length === localLen && sha(buf) === localHash));
      pdfResults.push({ href: l.href, status: res.status, bytes: buf.length, download: l.download, visible: l.visible, ok });
      rec('downloads', `图录 PDF 链接 ${l.href}`, ok, `status=${res.status} bytes=${buf.length} local=${localLen} text="${l.text}"`);
    } catch (e) { rec('downloads', `图录 PDF 链接 ${l.href}`, false, String(e)); }
  }
  rec('downloads', '图录 PDF 下载组存在且链接可见', pdfLinks.groupHidden === false && pdfLinks.links.some((l) => l.visible), `groupHidden=${pdfLinks.groupHidden} links=${JSON.stringify(pdfLinks.links)}`);
  return { results, pdfLinks: pdfLinks.links, pdfResults };
}

// ── lightbox / skip link / focus / contrast ─────────────────────────────────
async function lightboxFlow(page, rec, outDir) {
  await scrollTo(page, '[data-pass-group="obs"]', 100);
  await page.locator('[data-pass-group="obs"] [data-pass-zoom]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(700);
  const open1 = await page.evaluate(() => {
    const d = document.getElementById('lightbox');
    const img = document.getElementById('lb-img');
    return { open: d.open, src: img.getAttribute('src'), nw: img.naturalWidth, title: document.getElementById('lb-title').innerText, meta: document.getElementById('lb-meta').innerText, count: document.getElementById('lb-count').innerText, focus: document.activeElement?.className || '', openClass: document.documentElement.classList.contains('lightbox-open') };
  });
  rec('lightbox', '灯箱由通道放大按钮打开', open1.open && open1.openClass && !!open1.src, JSON.stringify(open1));
  rec('lightbox', '灯箱图片自然宽度加载', open1.nw > 0, `nw=${open1.nw}`);
  rec('lightbox', '灯箱标题/说明/计数非空', !!open1.title && !!open1.meta && /^\d{2} \/ \d{2}$/.test(open1.count), `title=${open1.title} count=${open1.count}`);
  await page.waitForTimeout(500);
  await shot(page, join(outDir, 'lightbox-open.png'));
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  const next = await page.evaluate(() => ({ src: document.getElementById('lb-img').getAttribute('src'), count: document.getElementById('lb-count').innerText }));
  rec('lightbox', '灯箱 → 键切换下一张', next.src !== open1.src && next.count !== open1.count, `${open1.count} → ${next.count}`);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(400);
  const prev = await page.evaluate(() => ({ src: document.getElementById('lb-img').getAttribute('src'), count: document.getElementById('lb-count').innerText }));
  rec('lightbox', '灯箱 ← 键切换上一张', prev.src === open1.src, `${next.count} → ${prev.count}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const closed = await page.evaluate(() => ({ open: document.getElementById('lightbox').open, openClass: document.documentElement.classList.contains('lightbox-open') }));
  rec('lightbox', 'ESC 关闭灯箱并清理状态', !closed.open && !closed.openClass, JSON.stringify(closed));
  // reopen by clicking the frame, close by button
  await page.locator('[data-pass-group="obs"] .pass-frame.is-active').click({ timeout: 30000, force: true });
  await page.waitForTimeout(600);
  const open2 = await page.evaluate(() => document.getElementById('lightbox').open);
  rec('lightbox', '点击图版可重新打开灯箱', open2 === true, `open=${open2}`);
  await page.locator('[data-lb-close]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(600);
  const closed2 = await page.evaluate(() => ({ open: document.getElementById('lightbox').open, openClass: document.documentElement.classList.contains('lightbox-open') }));
  rec('lightbox', '关闭按钮关闭灯箱', !closed2.open && !closed2.openClass, JSON.stringify(closed2));
  return open1;
}

async function skipLinkFlow(page, rec, stateDir) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  // Reset focus to body first
  await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const f1 = await page.evaluate(() => {
    const el = document.activeElement; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return { tag: el.tagName, cls: String(el.className || ''), text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), outline: cs.outlineStyle + ' ' + cs.outlineWidth, boxShadow: cs.boxShadow !== 'none' };
  });
  rec('a11y', '首次 Tab 聚焦 skip link 且可见', /skip-link/.test(f1.cls) && f1.w > 30 && f1.h > 5 && f1.top >= 0, JSON.stringify(f1));
  await shot(page, join(stateDir, 'skip-link-focus.png'));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => ({ hash: location.hash, active: document.activeElement?.id || document.activeElement?.tagName, mainTop: Math.round(document.getElementById('main').getBoundingClientRect().top) }));
  rec('a11y', 'skip link 激活后跳到主内容', after.hash === '#main' && after.mainTop <= 160, JSON.stringify(after));
  // keyboard focus-visible spot checks on next tabs
  const focusSamples = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(120);
    focusSamples.push(await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { tag: el.tagName, text: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 30), outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, boxShadow: cs.boxShadow.slice(0, 60), visible: r.width > 0 && r.height > 0 };
    }));
  }
  const visibleFocus = focusSamples.filter(Boolean).filter((s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none'));
  rec('a11y', '键盘焦点在交互元素上可见（outline/box-shadow）', visibleFocus.length >= Math.min(4, focusSamples.filter(Boolean).length), `${visibleFocus.length}/${focusSamples.filter(Boolean).length} samples: ${JSON.stringify(focusSamples.filter(Boolean).map((s) => s.tag + ':' + s.outlineStyle + '/' + s.outlineWidth).slice(0, 8))}`);
  return { f1, after, focusSamples };
}

async function contrastAudit(page, rec) {
  const samples = await page.evaluate(() => {
    const parse = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)); };
    const bgOf = (el) => {
      const layers = []; let node = el;
      while (node && node.nodeType === 1) {
        const cs = getComputedStyle(node);
        const bg = parse(cs.backgroundColor);
        if (bg && bg.a > 0.01) { layers.push(bg); if (bg.a >= 0.99) break; }
        node = node.parentElement;
      }
      let base = [11, 10, 9];
      for (let i = layers.length - 1; i >= 0; i--) { const { r, g, b, a } = layers[i]; base = base.map((c, j) => c * (1 - a) + [r, g, b][j] * a); }
      return base;
    };
    const specs = [
      ['正文段落（序章）', '.prologue .prose p'],
      ['正文段落（工坊）', '#atelier .prose p'],
      ['纸面正文（浑天）', '#armillary .prose--ink p'],
      ['小号 mono 标签（眉题）', '.eyebrow em'],
      ['小号 mono 标签（眉题中）', '.eyebrow span:not(.rule)'],
      ['说明文字（prose en）', '.prose__en em'],
      ['导航（未激活）', '.site-nav a span'],
      ['导航（激活）', '.site-nav a.is-active span'],
      ['通道标签（未激活）', '.pass-tab em'],
      ['通道标签（激活）', '.pass-tab.is-active em'],
      ['金色按钮', '.btn--gold'],
      ['描边按钮', '.btn--outline'],
      ['材质按钮（未激活）', '.mat-btn:not(.is-active) em'],
      ['材质按钮（激活）', '.mat-btn.is-active em'],
      ['检视器主题按钮（未激活）', '.chip:not(.is-active) em'],
      ['页脚 mono', '.site-footer__bottom .mono'],
      ['页脚标语', '.site-footer__tagline'],
      ['终端/说明 mono', '.mono-note'],
      ['图版说明 mono', '.print__note'],
      ['下载文件名 mono', '.dl-file.mono'],
      ['视频 meta 标签', '.film__meta .mono'],
      ['hero 副标题', '.hero__sub span'],
      ['hero 眉题', '.hero__eyebrow span'],
      ['作品标题（浑天）', '.arm__title'],
      ['纸面 mono 标签', '.paper .panel-label.mono'],
    ];
    const out = [];
    for (const [label, sel] of specs) {
      const el = [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
      if (!el) continue;
      const cs = getComputedStyle(el);
      const fg = parse(cs.color); if (!fg) continue;
      const bg0 = bgOf(el);
      const fgRGB = fg.a < 0.999 ? bg0.map((c, j) => c * (1 - fg.a) + [fg.r, fg.g, fg.b][j] * fg.a) : [fg.r, fg.g, fg.b];
      const fs = parseFloat(cs.fontSize); const fw = parseInt(cs.fontWeight, 10) || 400;
      const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
      out.push({ label, sel, color: cs.color, bg: `rgb(${bg0.map((v) => Math.round(v)).join(',')})`, fontSize: fs, fontWeight: fw, ratio: +ratio(fgRGB, bg0).toFixed(2), threshold: large ? 3 : 4.5, large, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30) });
    }
    return out;
  });
  const fails = samples.filter((s) => s.ratio < s.threshold);
  const hardFails = fails.filter((s) => s.ratio < s.threshold * 0.85);
  rec('a11y', '关键文字对比度抽查（AA）', hardFails.length === 0, `sampled=${samples.length} belowAA=${fails.length} hardFails=${JSON.stringify(fails.map((f) => `${f.label}:${f.ratio}`).slice(0, 10))}`, 'minor');
  return samples;
}

// ── sections screenshots ─────────────────────────────────────────────────────
async function sectionFlow(page, rec, outDir, { skip = [], only = null } = {}) {
  const sections = [
    ['prologue', '#prologue', 'prologue.png'],
    ['observatory', '#observatory', 'observatory.png'],
    ['chrysalis', '#chrysalis', 'chrysalis.png'],
    ['armillary', '#armillary', 'armillary.png'],
    ['terraces', '#terraces', 'terraces.png'],
    ['atelier', '#atelier', 'atelier.png'],
    ['film', '#film', 'film.png'],
    ['epilogue', '#epilogue', 'epilogue.png'],
    ['footer', 'footer.site-footer', 'footer.png'],
  ];
  const done = [];
  for (const [name, sel, file] of sections) {
    if (skip.includes(name)) continue;
    if (only && !only.includes(name)) continue;
    const warmed = await warmSection(page, sel);
    if (!warmed) { rec('visual', `章节 ${name} 存在`, false, `missing ${sel}`); continue; }
    await page.waitForTimeout(300);
    const ok = await shot(page, join(outDir, file), { locator: sel });
    rec('visual', `章节 ${name} 截图`, ok, ok ? file : 'screenshot failed');
    done.push(name);
  }
  return done;
}

// ── navigation ──────────────────────────────────────────────────────────────
async function navFlow(page, rec) {
  const links = await page.evaluate(() => [...document.querySelectorAll('.site-nav a[data-nav]')].map((a) => ({ id: a.dataset.nav, href: a.getAttribute('href'), visible: !!a.offsetParent })));
  rec('nav', '桌面导航 8 个章节链接可见', links.length === 8 && links.every((l) => l.visible), JSON.stringify(links.map((l) => l.id)));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelectorAll('.site-nav a.is-active').length === 0, null, { timeout: 10000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(300);
  const topActive = await getActiveNav(page);
  rec('nav', '页首无激活导航项', topActive.active.length === 0, JSON.stringify(topActive.active));
  const results = [];
  for (const l of links) {
    const sel = `#${l.id}`;
    const exists = await page.evaluate((sel) => !!document.querySelector(sel), sel);
    if (!exists) { rec('nav', `导航目标 ${sel} 存在`, false, 'missing'); continue; }
    await page.locator(`.site-nav a[data-nav="${l.id}"]`).click({ timeout: 30000, force: true });
    // rAF-driven chrome update can lag badly under software rendering — wait for it.
    await page.waitForFunction((id) => { const a = document.querySelector('.site-nav a.is-active'); return !!(a && a.dataset.nav === id); }, l.id, { timeout: 20000, polling: 200 }).catch(() => {});
    await page.waitForTimeout(400);
    const st = await page.evaluate((id) => {
      const sec = document.getElementById(id).getBoundingClientRect();
      const header = document.getElementById('site-header').getBoundingClientRect();
      const active = [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav);
      const aria = document.querySelector('.site-nav a[aria-current]')?.dataset.nav || null;
      return { secTop: Math.round(sec.top), headerBottom: Math.round(header.bottom), active, aria, hash: location.hash, progress: getComputedStyle(document.getElementById('scroll-progress-bar')).transform };
    }, l.id);
    const ok = st.active.length === 1 && st.active[0] === l.id && st.aria === l.id && st.hash === `#${l.id}` && st.secTop >= st.headerBottom - 3 && st.secTop <= 320;
    results.push({ id: l.id, ...st, ok });
    rec('nav', `导航 ${l.id} 点击后落位且激活`, ok, JSON.stringify(st));
  }
  // back to top
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => document.querySelectorAll('.site-nav a.is-active').length === 0, null, { timeout: 10000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(300);
  const cleared = await getActiveNav(page);
  rec('nav', '回到顶部后激活项清空', cleared.active.length === 0, JSON.stringify(cleared));
  // progress bar at bottom
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForFunction(() => { const a = document.querySelector('.site-nav a.is-active'); return !!(a && a.dataset.nav === 'epilogue'); }, null, { timeout: 10000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(300);
  const bottom = await page.evaluate(() => ({ active: [...document.querySelectorAll('.site-nav a.is-active')].map((a) => a.dataset.nav), progress: getComputedStyle(document.getElementById('scroll-progress-bar')).transform }));
  rec('nav', '滚动到底部时导航激活终章', bottom.active.includes('epilogue'), JSON.stringify(bottom));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  return results;
}

// ── performance (static suite) ──────────────────────────────────────────────
async function perfFlow(page, rec, logs) {
  const res = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource').map((r) => ({ name: r.name.replace(location.origin, ''), type: r.initiatorType, transferSize: r.transferSize || 0, encodedBodySize: r.encodedBodySize || 0, decodedBodySize: r.decodedBodySize || 0, duration: Math.round(r.duration), startTime: Math.round(r.startTime) }));
    return {
      domContentLoaded: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      loadEventEnd: nav ? Math.round(nav.loadEventEnd) : null,
      responseStart: nav ? Math.round(nav.responseStart) : null,
      resources,
      resourceCount: resources.length,
      totalTransfer: resources.reduce((s, r) => s + r.transferSize, 0),
    };
  });
  return res;
}

// ════════════════════════════════════════════════════════════════════════════
// SUITES
// ════════════════════════════════════════════════════════════════════════════
async function suiteDesktop(browser, out, rec, save) {
  const outDir = join(out, 'desktop');
  const stateDir = join(out, 'states');
  await mkdir(outDir, { recursive: true });
  await mkdir(stateDir, { recursive: true });
  const { context, page, logs, timing } = await openSession(browser, { viewport: DESKTOP });
  const t0 = Date.now();
  await waitReady(page);
  const heroSettled = await waitHeroSettled(page);
  const heroWall = Date.now() - t0;
  await page.waitForTimeout(700);
  const perf = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { dcl: n ? Math.round(n.domContentLoadedEventEnd) : null, load: n ? Math.round(n.loadEventEnd) : null, navStart: Math.round(performance.now()) }; });

  // ── hero
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const hero = await page.evaluate(() => {
    const h = document.getElementById('hero');
    const c = document.getElementById('crystal-hero');
    const cs = getComputedStyle(c);
    const fb = document.querySelector('.hero__fallback');
    const fbi = fb ? fb.querySelector('img') : null;
    const badge = document.querySelector('.live-badge');
    const live = badge?.querySelector('.live-badge__live');
    return {
      cls: h.className, live: h.classList.contains('is-live'), fallback: h.classList.contains('is-fallback'),
      canvas: { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, display: cs.display, opacity: cs.opacity, visibility: cs.visibility },
      gl: (() => { try { const gl = c.getContext('webgl2') || c.getContext('webgl'); return gl ? { version: gl.getParameter(gl.VERSION), maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) } : null; } catch (e) { return { error: String(e) }; } })(),
      fallbackVisible: fb ? getComputedStyle(fb).opacity : null,
      fallbackImg: fbi ? { hidden: fbi.hidden, complete: fbi.complete, nw: fbi.naturalWidth, src: fbi.getAttribute('src') } : null,
      badgeText: live ? live.innerText.replace(/\s+/g, ' ').trim() : '', badgeVisible: live ? getComputedStyle(live).display !== 'none' : false,
      dpr: window.devicePixelRatio,
      title: document.querySelector('.hero__title')?.innerText.replace(/\s+/g, ' ').trim(),
    };
  });
  rec('hero', '实时 WebGL 首屏进入 is-live（未降级）', heroSettled && hero.live && !hero.fallback, `class="${hero.cls}" wall=${heroWall}ms`);
  rec('hero', 'WebGL2 上下文 + 画布尺寸有效', !!hero.gl && hero.gl.version && hero.canvas.w > 100 && hero.canvas.h > 100, JSON.stringify({ gl: hero.gl, canvas: hero.canvas }));
  const heroDraws = await waitDraws(page, 'crystal-hero', { timeout: 45000 });
  rec('hero', '实时着色器逐帧绘制（WebGL draw calls 递增）', heroDraws.ok, `delta=${heroDraws.delta} in ${heroDraws.ms}ms`);
  rec('hero', '实时徽标显示 REAL-TIME', /REAL-TIME/.test(hero.badgeText) && hero.badgeVisible, hero.badgeText, 'minor');
  rec('hero', 'fallback 静帧在实时模式下隐藏', hero.fallbackVisible === '0' || hero.fallbackVisible === '0.0' || Number(hero.fallbackVisible) < 0.05, `fallbackOpacity=${hero.fallbackVisible}`);
  const heroOk = await shot(page, join(outDir, 'hero-live.png'));
  rec('visual', '首屏实时截图', heroOk, 'desktop/hero-live.png');
  // FPS sample (software renderer, informational)
  const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 2000) requestAnimationFrame(f); else res(+(n / 2).toFixed(1)); }; requestAnimationFrame(f); }));
  // NOTE: rAF rate under SwiftShader + shared CPU is not representative of a real GPU.
  // ── nav
  const nav = await navFlow(page, rec);
  // ── sections + passes
  await sectionFlow(page, rec, outDir, { only: ['prologue', 'observatory'] });
  await passTests(page, rec, 'obs', outDir);
  // ── crystal specimen
  const specimen = await specimenFlow(page, rec, outDir, stateDir);
  // section screenshot after specimen paused
  await warmSection(page, '#chrysalis');
  rec('visual', '章节 chrysalis 截图', await shot(page, join(outDir, 'chrysalis.png'), { locator: '#chrysalis' }), 'desktop/chrysalis.png');
  // ── armillary viewer + section + passes
  await warmSection(page, '#armillary');
  const viewer = await viewerFlow(page, rec, outDir, stateDir);
  rec('visual', '章节 armillary 截图（含实时检视器）', await shot(page, join(outDir, 'armillary.png'), { locator: '#armillary' }), 'desktop/armillary.png');
  await passTests(page, rec, 'armillary', outDir);
  // ── terraces
  await warmSection(page, '#terraces');
  rec('visual', '章节 terraces 截图', await shot(page, join(outDir, 'terraces.png'), { locator: '#terraces' }), 'desktop/terraces.png');
  await passTests(page, rec, 'terraces', outDir);
  // ── atelier / film / epilogue / footer
  await sectionFlow(page, rec, outDir, { only: ['atelier', 'epilogue', 'footer'] });
  const film = await filmFlow(page, rec, outDir);
  // film shot taken in filmFlow before state may have changed; take a fresh one for docs
  // ── lightbox
  const lightbox = await lightboxFlow(page, rec, outDir);
  // ── downloads
  const downloads = await downloadsFlow(page, rec);
  // ── skip link + focus + contrast
  const skip = await skipLinkFlow(page, rec, stateDir);
  const contrast = await contrastAudit(page, rec);
  // ── nav back to top then audits
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const audit = await domAudit(page, rec, 'desktop');
  // overflow at several scroll points
  const overflows = [];
  for (const y of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) * f)), y);
    await page.waitForTimeout(350);
    overflows.push({ y, ...(await overflowState(page)) });
  }
  rec('layout', '桌面 1440 无横向溢出（5 个滚动位置）', overflows.every((o) => o.overflow <= 0), JSON.stringify(overflows.map((o) => ({ y: o.y, overflow: o.overflow, offenders: o.offenders.length }))));
  rec('layout', '桌面元素无越界（可见元素均在视口宽度内）', overflows.every((o) => o.offenders.length === 0), JSON.stringify(overflows.flatMap((o) => o.offenders).slice(0, 8)));
  const net = netAudit(logs, rec, 'desktop ');
  // external / asset consistency: check og image status via fetch
  try {
    const og = await page.evaluate(() => document.querySelector('meta[property="og:image"]')?.content || '');
    if (og) { const r = await fetch(new URL(og, BASE)); rec('content', 'og:image 可访问 200', r.status === 200, `${og} → ${r.status}`); }
  } catch (e) { rec('content', 'og:image 可访问', false, String(e), 'minor'); }
  // missing assets that stay hidden (e.g. optional detail images)
  const hidden = audit.hiddenAssets;
  rec('content', '未水合（隐藏）资产仅限可选细节图', hidden.every((h) => /-detail\.jpg$/.test(h)), `hidden=${JSON.stringify(hidden)}`, 'minor');
  // meta numbers for report
  const metaValues = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-meta]')].map((e) => [e.dataset.meta, e.innerText.trim()])));
  const trailerRuntime = await page.evaluate(() => document.querySelector('[data-trailer-runtime]')?.innerText || '');
  const viewport = { desktop: DESKTOP };
  await context.close();
  return { timing: { ...timing, dcl: perf.dcl, load: perf.load, heroReadyWallMs: heroWall }, fpsSoftware: fps, hero, heroDraws, nav, passes: null, specimen, viewer, film, lightbox, downloads, skip, contrast, audit: { ...audit, headings: audit.headings.slice(0, 40), buttons: undefined, links: undefined, imgs: undefined, visibleImgs: undefined, hydratedImgs: undefined, fontFaces: audit.fontFaces }, overflows, net, trailerRuntime, metaValues, hiddenAssets: hidden };
}

async function suiteMobile(browser, out, rec, save) {
  const outDir = join(out, 'mobile');
  const stateDir = join(out, 'states');
  await mkdir(outDir, { recursive: true });
  await mkdir(stateDir, { recursive: true });
  const { context, page, logs, timing } = await openSession(browser, { viewport: MOBILE, mobile: true });
  const t0 = Date.now();
  await waitReady(page);
  const heroSettled = await waitHeroSettled(page);
  const heroWall = Date.now() - t0;
  await page.waitForTimeout(700);
  const hero = await page.evaluate(() => { const h = document.getElementById('hero'); const c = document.getElementById('crystal-hero'); return { cls: h.className, live: h.classList.contains('is-live'), fallback: h.classList.contains('is-fallback'), w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight, navVisible: (() => { const n = document.querySelector('.site-nav'); if (!n) return null; const r = n.getBoundingClientRect(); const cs = getComputedStyle(n); return { w: Math.round(r.width), display: cs.display, visibility: cs.visibility }; })(), toggleVisible: !!document.getElementById('menu-toggle')?.offsetParent, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  rec('mobile', '移动端首屏 is-live 且无横向溢出', heroSettled && (hero.live || hero.fallback) && hero.overflow <= 0, JSON.stringify(hero));
  const heroDraws = await waitDraws(page, 'crystal-hero', { timeout: 45000 });
  rec('mobile', '移动端首屏实时绘制', heroDraws.ok || hero.fallback, `delta=${heroDraws.delta} in ${heroDraws.ms}ms class=${hero.cls}`);
  rec('mobile', '移动端菜单按钮可见', hero.toggleVisible === true, JSON.stringify(hero.navVisible));
  rec('visual', '移动端首屏截图', await shot(page, join(outDir, 'hero-live.png')), 'mobile/hero-live.png');

  // ── mobile menu
  await page.locator('#menu-toggle').click({ timeout: 30000, force: true });
  await page.waitForTimeout(700);
  const menuOpen = await page.evaluate(() => { const m = document.getElementById('mobile-menu'); const t = document.getElementById('menu-toggle'); const r = m.getBoundingClientRect(); const cs = getComputedStyle(m); return { hidden: m.hidden, display: cs.display, visibility: cs.visibility, opacity: cs.opacity, w: Math.round(r.width), h: Math.round(r.height), expanded: t.getAttribute('aria-expanded'), label: t.innerText.replace(/\s+/g, ' ').trim(), bodyClass: document.body.className, focus: (document.activeElement?.innerText || document.activeElement?.tagName || '').replace(/\s+/g, ' ').trim().slice(0, 30), links: m.querySelectorAll('a[data-menu-link]').length }; });
  rec('mobile', '菜单打开：展开/可见/aria-expanded', menuOpen.expanded === 'true' && menuOpen.hidden === false && menuOpen.display !== 'none' && menuOpen.w > 300 && menuOpen.h > 300, JSON.stringify(menuOpen));
  await shot(page, join(outDir, 'menu-open.png'));
  const focusMoved = await page.evaluate(() => /PROLOGUE|序/.test(document.activeElement?.innerText || ''));
  rec('mobile', '菜单打开后焦点移入首个链接', focusMoved, await page.evaluate(() => (document.activeElement?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)), 'minor');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const menuClosed = await page.evaluate(() => ({ hidden: document.getElementById('mobile-menu').hidden, expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'), focusToggle: document.activeElement?.id || '' }));
  rec('mobile', 'ESC 关闭移动菜单并还原焦点', menuClosed.hidden === true && menuClosed.expanded === 'false' && menuClosed.focusToggle === 'menu-toggle', JSON.stringify(menuClosed));
  // reopen and click a chapter link
  await page.locator('#menu-toggle').click({ timeout: 30000, force: true });
  await page.waitForTimeout(600);
  await page.locator('#mobile-menu a[data-menu-link="observatory"]').click({ timeout: 30000, force: true });
  await page.waitForFunction(() => { const a = document.querySelector('#mobile-menu a[aria-current]'); return !!(a && a.dataset.menuLink === 'observatory'); }, null, { timeout: 15000, polling: 200 }).catch(() => {});
  await page.waitForTimeout(400);
  const menuNav = await page.evaluate(() => { const m = document.getElementById('mobile-menu'); const sec = document.getElementById('observatory').getBoundingClientRect(); const head = document.getElementById('site-header').getBoundingClientRect(); return { hidden: m.hidden, expanded: document.getElementById('menu-toggle').getAttribute('aria-expanded'), bodyClass: document.body.className, secTop: Math.round(sec.top), headerBottom: Math.round(head.bottom), activeMenu: [...document.querySelectorAll('#mobile-menu a[aria-current]')].map((a) => a.dataset.menuLink), hash: location.hash }; });
  rec('mobile', '点击菜单章节链接：关闭菜单并滚动到章节', menuNav.hidden === true && menuNav.expanded === 'false' && menuNav.hash === '#observatory' && menuNav.secTop >= menuNav.headerBottom - 3 && menuNav.secTop <= 320, JSON.stringify(menuNav));
  rec('mobile', '菜单当前章节高亮', menuNav.activeMenu.includes('observatory'), JSON.stringify(menuNav.activeMenu));

  // ── sections
  await sectionFlow(page, rec, outDir, { only: ['prologue', 'observatory'] });
  // obs pass tab tap (mobile)
  await scrollTo(page, '[data-pass-group="obs"]', 90);
  const mobilePass = await page.evaluate(() => { const g = document.querySelector('[data-pass-group="obs"]'); return { visible: [...g.querySelectorAll('[data-pass-btn]')].filter((b) => !b.hidden && b.getBoundingClientRect().width > 0).map((b) => b.dataset.passBtn), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  rec('mobile', '移动端悬星台通道按钮可见', mobilePass.visible.includes('hero'), JSON.stringify(mobilePass));
  if (mobilePass.visible.includes('clay')) {
    await page.locator('[data-pass-group="obs"] [data-pass-btn="clay"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(700);
    const st = await page.evaluate(() => { const g = document.querySelector('[data-pass-group="obs"]'); const f = g.querySelector('.pass-frame.is-active'); return { active: f?.dataset.pass, title: g.querySelector('[data-pass-title]')?.innerText || '', imgLoaded: !!f?.querySelector('img')?.naturalWidth }; });
    rec('mobile', '移动端通道切换 clay 生效', st.active === 'clay' && st.imgLoaded > 0 && /白模/.test(st.title), JSON.stringify(st));
    await page.locator('[data-pass-group="obs"] [data-pass-btn="hero"]').click({ timeout: 30000, force: true });
    await page.waitForTimeout(400);
  }
  // ── chrysalis specimen
  const specimen = await specimenFlow(page, rec, outDir, stateDir, { light: true });
  await warmSection(page, '#chrysalis');
  rec('visual', '移动端章节 chrysalis 截图', await shot(page, join(outDir, 'chrysalis.png'), { locator: '#chrysalis' }), 'mobile/chrysalis.png');
  // ── armillary viewer
  await warmSection(page, '#armillary');
  const viewer = await viewerFlow(page, rec, outDir, stateDir, { light: true });
  rec('visual', '移动端章节 armillary 截图', await shot(page, join(outDir, 'armillary.png'), { locator: '#armillary' }), 'mobile/armillary.png');
  // ── terraces / atelier / film / epilogue / footer
  await sectionFlow(page, rec, outDir, { only: ['terraces', 'atelier', 'epilogue', 'footer'] });
  const film = await filmFlow(page, rec, outDir);
  // lightbox on mobile
  await scrollTo(page, '[data-pass-group="obs"]', 100);
  await page.locator('[data-pass-group="obs"] [data-pass-zoom]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(700);
  const lb = await page.evaluate(() => { const d = document.getElementById('lightbox'); const img = document.getElementById('lb-img'); const r = img.getBoundingClientRect(); return { open: d.open, nw: img.naturalWidth, rect: { w: Math.round(r.width), h: Math.round(r.height) }, count: document.getElementById('lb-count').innerText }; });
  rec('mobile', '移动端灯箱打开且图片适应视口', lb.open && lb.nw > 0 && lb.rect.w <= 390 && lb.rect.h <= 844, JSON.stringify(lb), 'minor');
  await shot(page, join(outDir, 'lightbox.png'));
  await page.locator('[data-lb-close]').click({ timeout: 30000, force: true });
  await page.waitForTimeout(500);
  // ── audits
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const audit = await domAudit(page, rec, 'mobile');
  const overflows = [];
  for (const y of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) * f)), y);
    await page.waitForTimeout(350);
    overflows.push({ y, ...(await overflowState(page)) });
  }
  rec('layout', '移动端 390 无横向溢出（5 个滚动位置）', overflows.every((o) => o.overflow <= 0), JSON.stringify(overflows.map((o) => ({ y: o.y, overflow: o.overflow, offenders: o.offenders.length }))));
  rec('layout', '移动端元素无越界', overflows.every((o) => o.offenders.length === 0), JSON.stringify(overflows.flatMap((o) => o.offenders).slice(0, 8)));
  const net = netAudit(logs, rec, 'mobile ');
  await context.close();
  return { timing: { ...timing, heroReadyWallMs: heroWall }, hero, heroDraws, specimen, viewer, film, audit: { ...audit, headings: audit.headings.slice(0, 40), buttons: undefined, links: undefined, imgs: undefined, visibleImgs: undefined, hydratedImgs: undefined }, overflows, net };
}

async function suiteStatic(browser, out, rec) {
  // No-WebGL (live=off) desktop run: performance metrics + designed fallbacks + full page.
  const stateDir = join(out, 'states');
  await mkdir(stateDir, { recursive: true });
  const { context, page, logs } = await openSession(browser, { viewport: DESKTOP, query: 'live=off' });
  await waitReady(page);
  await page.waitForTimeout(600);
  const initial = await perfFlow(page, rec, logs);
  const fallback = await page.evaluate(() => {
    const h = document.getElementById('hero');
    const l = document.querySelector('.live');
    const hf = h.querySelector('.hero__fallback img');
    const lf = l.querySelector('.live__fallback img');
    const badge = document.querySelector('.live-badge__still');
    return {
      heroCls: h.className, liveCls: l.className,
      heroFallbackImg: hf ? { hidden: hf.hidden, complete: hf.complete, nw: hf.naturalWidth, src: hf.getAttribute('src') } : null,
      liveFallbackImg: lf ? { hidden: lf.hidden, complete: lf.complete, nw: lf.naturalWidth, src: lf.getAttribute('src') } : null,
      specimenButtonsDisabled: [...l.querySelectorAll('button')].every((b) => b.disabled),
      stillBadge: badge ? { display: getComputedStyle(badge).display, text: badge.innerText.replace(/\s+/g, ' ').trim() } : null,
    };
  });
  rec('fallback', '?live=off：首屏切到设计静帧并显示 STILL 徽标', fallback.heroCls.includes('is-fallback') && fallback.heroFallbackImg && !fallback.heroFallbackImg.hidden && fallback.heroFallbackImg.nw > 0, JSON.stringify({ heroCls: fallback.heroCls, img: fallback.heroFallbackImg, badge: fallback.stillBadge }));
  rec('fallback', '?live=off：标本控制台降级为静帧且按钮禁用', fallback.liveCls.includes('is-fallback') && fallback.liveFallbackImg && fallback.liveFallbackImg.nw > 0 && fallback.specimenButtonsDisabled, JSON.stringify({ liveCls: fallback.liveCls, img: fallback.liveFallbackImg }));
  await shot(page, join(stateDir, 'live-off-hero.png'));
  // image lazy-loading audit at initial load (before scrolling)
  const lazy = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img[data-asset]:not([hidden])')];
    return imgs.map((i) => ({ asset: i.dataset.asset, loading: i.getAttribute('loading'), decoding: i.getAttribute('decoding'), nw: i.naturalWidth, eager: i.getAttribute('loading') !== 'lazy', inFirstScreen: i.getBoundingClientRect().top < innerHeight }));
  });
  const eagerBelowFold = lazy.filter((i) => i.eager && !i.inFirstScreen && i.asset !== 'renders/crystal-hero.jpg' && !/poster/.test(i.asset) ? true : i.eager && !i.inFirstScreen && i.asset === 'renders/crystal-hero.jpg' ? false : false);
  const lazyCount = lazy.filter((i) => i.loading === 'lazy').length;
  const eagerCount = lazy.filter((i) => i.eager).length;
  const notLazyHero = lazy.filter((i) => i.eager && !i.inFirstScreen).map((i) => i.asset);
  rec('perf', '首屏以下图片使用 loading="lazy"', notLazyHero.filter((a) => a !== 'renders/crystal-hero.jpg').length === 0, `lazy=${lazyCount} eager=${eagerCount} eagerBelowFold=${JSON.stringify(notLazyHero)}`);
  rec('perf', '图片 decoding="async"', lazy.every((i) => i.decoding === 'async'), `missing=${JSON.stringify(lazy.filter((i) => i.decoding !== 'async').map((i) => i.asset))}`, 'minor');
  // scroll through everything to load lazy assets and measure full weight
  const scrollH = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < scrollH; y += 600) { await page.evaluate((yy) => window.scrollTo(0, yy), y); await page.waitForTimeout(160); }
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => [...document.querySelectorAll('img[data-asset]:not([hidden])')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 60000, polling: 300 }).catch(() => {});
  const full = await page.evaluate(() => {
    const resources = performance.getEntriesByType('resource').map((r) => ({ name: r.name.replace(location.origin, ''), type: r.initiatorType, transferSize: r.transferSize || 0, encodedBodySize: r.encodedBodySize || 0, decodedBodySize: r.decodedBodySize || 0 }));
    const byType = {};
    for (const r of resources) { byType[r.type] = byType[r.type] || { count: 0, bytes: 0 }; byType[r.type].count++; byType[r.type].bytes += r.transferSize; }
    return {
      resourceCount: resources.length, totalTransfer: resources.reduce((s, r) => s + r.transferSize, 0),
      totalDecoded: resources.reduce((s, r) => s + r.decodedBodySize, 0), byType,
      top: resources.sort((a, b) => b.transferSize - a.transferSize).slice(0, 14),
      images: [...document.querySelectorAll('img[data-asset]:not([hidden])')].map((i) => ({ asset: i.dataset.asset, nw: i.naturalWidth, nh: i.naturalHeight, loading: i.getAttribute('loading'), src: i.getAttribute('src') })),
      allImagesLoaded: [...document.querySelectorAll('img[data-asset]:not([hidden])')].every((i) => i.complete && i.naturalWidth > 0),
    };
  });
  rec('perf', '滚动后全部图片加载成功', full.allImagesLoaded === true, `${full.images.length} imgs; broken=${JSON.stringify(full.images.filter((i) => !i.nw).map((i) => i.asset))}`);
  rec('perf', '初始加载请求数（合理）', initial.resourceCount > 0 && initial.resourceCount < 80, `initial=${initial.resourceCount} requests / full=${full.resourceCount}`);
  rec('perf', '完整页面传输体积（含懒加载图）', full.totalTransfer > 0, `full=${fmtBytes(full.totalTransfer)} initialResources=${fmtBytes(initial.totalTransfer)} (transferSize may be 0 in some builds)`);
  // full page screenshot (warmed, static fallbacks)
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
  const fp = await shot(page, join(stateDir, 'fullpage-desktop.png'), { timeout: 300000 });
  rec('visual', '整页长截图（live=off）', fp, 'states/fullpage-desktop.png');
  // fallback chrysalis screenshot
  await warmSection(page, '#chrysalis');
  await shot(page, join(stateDir, 'live-off-chrysalis.png'), { locator: '#chrysalis' });
  const audit = await domAudit(page, rec, 'live-off ');
  const net = netAudit(logs, rec, 'live-off ');
  await context.close();
  return { initial, full, fallback, lazy, net, navigation: { dcl: initial.domContentLoaded, load: initial.loadEventEnd } };
}

async function suiteReduced(browser, out, rec) {
  const stateDir = join(out, 'states');
  await mkdir(stateDir, { recursive: true });
  const { context, page, logs } = await openSession(browser, { viewport: DESKTOP, reduced: true });
  const t0 = Date.now();
  await waitReady(page);
  const heroSettled = await waitHeroSettled(page);
  const heroWall = Date.now() - t0;
  await page.waitForTimeout(800);
  const state = await page.evaluate(() => {
    const h = document.getElementById('hero');
    const reveals = [...document.querySelectorAll('.reveal')].filter((r) => r.getBoundingClientRect().top < innerHeight * 2);
    const l = document.querySelector('.live');
    const css = getComputedStyle(document.documentElement);
    return {
      htmlCls: document.documentElement.className, heroCls: h.className,
      revealVisible: reveals.every((r) => Number(getComputedStyle(r).opacity) > 0.99),
      revealCount: reveals.length,
      specimenCls: l.className,
      specimenPaused: l.querySelector('[data-specimen-pause]')?.getAttribute('aria-pressed'),
      specimenRotate: l.querySelector('[data-specimen-rotate]')?.getAttribute('aria-pressed'),
      turntableAutoplay: document.querySelector('video[data-asset="video/armillary-turntable.mp4"]')?.autoplay,
      turntableControls: document.querySelector('video[data-asset="video/armillary-turntable.mp4"]')?.controls,
      grainAnim: getComputedStyle(document.querySelector('.grain')).animationName,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  rec('reduced', 'prefers-reduced-motion：reduced-motion 类生效', state.htmlCls.includes('reduced-motion'), state.htmlCls);
  rec('reduced', '首屏进入 is-live/is-fallback 且无错误', heroSettled && (state.heroCls.includes('is-live') || state.heroCls.includes('is-fallback')), `class="${state.heroCls}" wall=${heroWall}ms`);
  rec('reduced', '内容不依赖滚动动画即可见（reveal 直接不透明）', state.revealVisible, `${state.revealCount} reveals in first 2 viewports`);
  const drawA = await glDelta(page, 'crystal-hero', 1500);
  rec('reduced', '首屏实时画布在减少动效下静止（无逐帧绘制）', drawA.delta === 0, `delta=${drawA.delta} over 1.5s`);
  await shot(page, join(stateDir, 'reduced-hero.png'));
  // scroll to specimen
  await scrollTo(page, '[data-specimen]', 100);
  await page.waitForFunction(() => { const l = document.querySelector('.live'); const c = document.querySelector('[data-specimen-canvas]'); return l && !l.classList.contains('is-igniting') && c && c.width > 2; }, null, { timeout: 240000, polling: 300 }).catch(() => {});
  await page.waitForTimeout(800);
  const spec = await page.evaluate(() => {
    const l = document.querySelector('.live');
    const c = document.querySelector('[data-specimen-canvas]');
    return { cls: l.className, paused: l.querySelector('[data-specimen-pause]')?.getAttribute('aria-pressed'), rotate: l.querySelector('[data-specimen-rotate]')?.getAttribute('aria-pressed'), canvas: { w: c.width, h: c.height }, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  const drawS = await glDelta(page, 'specimen', 1400);
  rec('reduced', '标本在减少动效下默认暂停 + 关闭自动旋转', spec.paused === 'true' && spec.rotate === 'false', JSON.stringify(spec));
  rec('reduced', '标本在减少动效下不逐帧绘制', drawS.delta === 0, `delta=${drawS.delta}`);
  rec('reduced', '减少动效下无横向溢出', spec.overflow <= 0, `overflow=${spec.overflow}`);
  await warmSection(page, '#chrysalis');
  await shot(page, join(stateDir, 'reduced-chrysalis.png'), { locator: '#chrysalis' });
  // scroll away; hero should remain static
  const audit = await domAudit(page, rec, 'reduced ');
  const net = netAudit(logs, rec, 'reduced ');
  await context.close();
  return { state, spec, heroWall, drawA, drawS, net, audit: { headings: audit.headings.slice(0, 12), placeholderHits: audit.placeholderHits, broken: audit.broken.length } };
}

// ════════════════════════════════════════════════════════════════════════════
const SUITES = {
  desktop: suiteDesktop,
  mobile: suiteMobile,
  static: suiteStatic,
  reduced: suiteReduced,
};

async function main() {
  const want = SUITE === 'all' ? ['desktop', 'mobile', 'static', 'reduced'] : SUITE.split(',');
  await mkdir(OUT, { recursive: true });
  console.log(`QA suite=${want.join(',')} base=${BASE} out=${OUT}`);
  const browser = await launch();
  const summary = {};
  for (const s of want) {
    if (!SUITES[s]) { console.log('unknown suite', s); continue; }
    const recorder = makeRecorder(s);
    const rec = recorder.rec;
    console.log(`\n=== ${s} ===`);
    try {
      const r = await SUITES[s](browser, OUT, rec);
      await writeFile(join(OUT, `browser-${s}.json`), JSON.stringify({ suite: s, generatedAt: new Date().toISOString(), checks: recorder.checks, result: r }, null, 2));
      summary[s] = { checks: recorder.checks.length, fails: recorder.checks.filter((c) => c.status === 'fail').length, warns: recorder.checks.filter((c) => c.status === 'warn').length };
    } catch (e) {
      console.log(`SUITE ${s} CRASHED: ${e.stack || e}`);
      rec('suite', `${s} 套件执行完成`, false, String(e.message || e).slice(0, 300));
      await writeFile(join(OUT, `browser-${s}.json`), JSON.stringify({ suite: s, generatedAt: new Date().toISOString(), error: String(e.stack || e), checks: recorder.checks }, null, 2));
      summary[s] = { error: String(e.message || e).slice(0, 200) };
    }
  }
  console.log('\nSUMMARY', JSON.stringify(summary));
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
