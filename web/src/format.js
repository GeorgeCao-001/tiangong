// TIANGONG — small formatting helpers shared by meta bindings and counters.
export function fmtInt(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return '—';
  return new Intl.NumberFormat('en-US').format(v);
}

export function fmtSpp(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  return `${Math.round(v)} spp`;
}

export function fmtCount(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  return String(Math.round(v));
}

export function fmtDuration(sec) {
  let s = Number(sec);
  if (!Number.isFinite(s)) return '—';
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(ss).padStart(2, '0')}s`;
  return `${ss}s`;
}

export function fmtRes(v) {
  if (v === undefined || v === null || v === '') return '—';
  if (Array.isArray(v) && v.length >= 2) return `${v[0]} × ${v[1]}`;
  if (typeof v === 'object') {
    const w = v.width ?? v.w ?? v.x;
    const h = v.height ?? v.h ?? v.y;
    if (w && h) return `${w} × ${h}`;
    return '—';
  }
  const s = String(v).trim();
  const m = s.match(/(\d{2,5})\s*[x×X*]\s*(\d{2,5})/);
  if (m) return `${m[1]} × ${m[2]}`;
  return s;
}

export function fmtRenderer(v) {
  if (v === undefined || v === null || v === '') return '—';
  if (typeof v === 'object') {
    const parts = [];
    for (const k of ['name', 'engine', 'renderer', 'version', 'device', 'backend', 'mode']) {
      const val = v[k];
      if (val !== undefined && val !== null && typeof val !== 'object' && String(val).trim()) parts.push(String(val).trim());
    }
    const uniq = [...new Set(parts)];
    return uniq.length ? uniq.join(' · ') : '—';
  }
  return String(v).replace(/\s+/g, ' ').trim() || '—';
}

export function fmtGrid(v) {
  if (Array.isArray(v) && v.length) {
    const allSame = v.every((x) => Number(x) === Number(v[0]));
    if (allSame) {
      const sup = { 2: '²', 3: '³', 4: '⁴' };
      return `${v[0]}${sup[v.length] || `^${v.length}`}`;
    }
    return v.join(' × ');
  }
  if (v === undefined || v === null || v === '') return '—';
  return String(v);
}

export function pad(n, width = 4) {
  return String(Math.max(0, Math.round(Number(n) || 0))).padStart(width, '0');
}
