/* ==========================================================
   지표 — work/Trade-auto(indicators.rs) · repos_bitback/src/beginner.py 이식
   ========================================================== */

/** pandas ewm(alpha, adjust=False, min_periods) */
export function ewm(x, alpha, minPeriods) {
  const out = new Array(x.length).fill(null);
  let y = null, cnt = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (v === null || v === undefined || Number.isNaN(v)) {
      if (cnt >= minPeriods) out[i] = y;
      continue;
    }
    y = cnt === 0 ? v : (1 - alpha) * y + alpha * v;
    cnt++;
    if (cnt >= minPeriods) out[i] = y;
  }
  return out;
}

export function ema(values, n) {
  return ewm(values || [], 2 / (n + 1), n);
}

/** Wilder RSI(n) — 하락분이 0 이면 100 */
export function rsi(values, n = 14) {
  const v = values || [];
  if (v.length < n + 1) return new Array(v.length).fill(null);
  const up = new Array(v.length).fill(null), dn = new Array(v.length).fill(null);
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    up[i] = Math.max(d, 0);
    dn[i] = Math.max(-d, 0);
  }
  const u = ewm(up, 1 / n, n), d = ewm(dn, 1 / n, n);
  const out = [];
  for (let i = 0; i < v.length; i++) {
    const a = u[i], b = d[i];
    if (a === null || b === null) out.push(a !== null && b === 0 ? 100 : null);
    else if (b === 0) out.push(100);
    else out.push(100 - 100 / (1 + a / b));
  }
  return out;
}

/** Wilder ATR(n) — 마지막 확정봉 기준 */
export function atr(candles, n = 14) {
  const cs = candles || [];
  if (!cs.length) return 0;
  const tr = [];
  for (let i = 0; i < cs.length; i++) {
    const hl = cs[i].h - cs[i].l;
    if (i === 0) tr.push(hl);
    else {
      const pc = cs[i - 1].c;
      tr.push(Math.max(hl, Math.abs(cs[i].h - pc), Math.abs(cs[i].l - pc)));
    }
  }
  const vals = ewm(tr, 1 / n, n);
  for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return vals[i] || 0;
  return 0;
}

/** 마지막 종가가 EMA200 대비 몇 % */
export function emaGapPct(candles) {
  const cs = candles || [];
  if (cs.length < 200) return null;
  const closes = cs.map(c => c.c);
  const e = ema(closes, 200)[closes.length - 1];
  if (!e) return null;
  return (closes[closes.length - 1] / e - 1) * 100;
}

/** 최근 7일 로그수익률 표준편차 × sqrt(하루 봉 수) × 100 */
export function dailyVolPct(candles, barMs = 900000) {
  const cs = candles || [];
  if (cs.length < 2) return null;
  const perDay = Math.max(1, Math.floor(86400000 / barMs));
  const n = perDay * 7;
  const minp = Math.ceil(n * 0.446);
  const closes = cs.map(c => c.c);
  const lo = Math.max(1, closes.length - n);
  const r = [];
  for (let i = lo; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
  }
  if (r.length < minp) return null;
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.length > 1 ? r.reduce((a, b) => a + (b - m) * (b - m), 0) / (r.length - 1) : 0;
  return Math.sqrt(variance) * Math.sqrt(perDay) * 100;
}

/** 최근 24시간 등락 % */
export function ret24hPct(candles, barMs = 900000) {
  const cs = candles || [];
  const k = Math.max(1, Math.floor(86400000 / barMs));
  if (cs.length <= k) return null;
  const prev = cs[cs.length - 1 - k].c;
  if (prev <= 0) return null;
  return (cs[cs.length - 1].c / prev - 1) * 100;
}

/** 가격대별 소수 자리 */
export function priceDigits(price) {
  const p = Math.abs(price || 0);
  if (p >= 1000) return 1;
  if (p >= 10) return 2;
  if (p >= 1) return 3;
  if (p >= 0.01) return 5;
  if (p >= 0.0001) return 7;
  return 9;
}

export function fmtPrice(value, digits) {
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
}
