// TIANGONG — film section: trailer runtime + lazy turntable playback.
const PLAY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';

export function initFilm() {
  initTrailer();
  initTurntable();
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function initTrailer() {
  const trailer = document.getElementById('trailer');
  const runtimeEl = document.querySelector('[data-trailer-runtime]');
  if (!trailer) return;
  if (runtimeEl) {
    trailer.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(trailer.duration) && trailer.duration > 0) {
        runtimeEl.innerHTML = `${fmtClock(trailer.duration)} <em>MIN</em>`;
      }
    }, { once: true });
  }
  trailer.addEventListener('error', () => {
    const screen = trailer.closest('.film__screen');
    const soon = document.querySelector('.film__soon');
    if (screen) screen.hidden = true;
    if (soon) soon.hidden = false;
    if (runtimeEl) runtimeEl.innerHTML = '即将公布 <em>TBA</em>';
  }, { once: true });
}

function initTurntable() {
  const video = document.querySelector('video[data-asset="video/armillary-turntable.mp4"]');
  if (!video) return;
  const figure = video.closest('figure');
  const btn = document.querySelector('[data-turntable-toggle]');
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduced) {
    // no autoplay under reduced motion — let the visitor start it explicitly
    video.removeAttribute('autoplay');
    video.controls = true;
    video.loop = true;
    if (btn) btn.hidden = true;
    return;
  }

  video.muted = true;
  if (btn) btn.hidden = false;
  let userPaused = false;

  const sync = () => {
    if (!btn) return;
    const playing = !video.paused && !video.ended;
    btn.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
    btn.setAttribute('aria-label', playing ? '暂停转台影像' : '播放转台影像');
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
  };

  if (btn) {
    btn.addEventListener('click', () => {
      if (video.paused) {
        userPaused = false;
        const p = video.play();
        if (p && p.catch) p.catch(() => {});
      } else {
        userPaused = true;
        video.pause();
      }
    });
  }
  video.addEventListener('play', sync);
  video.addEventListener('pause', sync);
  video.addEventListener('error', () => {
    if (figure) figure.hidden = true;
  }, { once: true });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) {
          if (!userPaused) {
            const p = video.play();
            if (p && p.catch) p.catch(() => {});
          }
        } else {
          video.pause();
        }
      }
    }, { threshold: 0.25 });
    io.observe(video);
  } else {
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
  }
  sync();
}
