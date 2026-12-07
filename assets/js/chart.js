/* ==========================================================
   캔들 차트 — 화이트/연회색 그리드 위 15분봉 · 1시간봉
   ========================================================== */

const C = {
  bg: '#f8fafc',
  grid: '#e9edf3',
  axis: '#a6b0be',
  up: '#12a56b',
  dn: '#e8546a',
  ema: '#bcc9da',
  entry: '#2f6df6',
  stop: '#e8546a',
  tp: '#12a56b',
  ink: '#0f1a2a',
  cross: '#c6d0dd',
};

/* 캔버스 텍스트는 시스템 폰트 — Pretendard 웹 서브셋은 글자 조각이 나뉘어 숫자 사이가 벌어진다 */
const FONT = (w, s) => `${w} ${s}px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Segoe UI", sans-serif`;

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

const pad2 = n => String(n).padStart(2, '0');

/** 축·라벨용 짧은 가격 (폭에 맞춰 자릿수를 줄인다) */
export function shortPrice(v, dg = 2) {
  const a = Math.abs(v);
  if (a >= 10000) return v.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (a >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(dg, 1), maximumFractionDigits: Math.min(dg, 1) });
  if (a >= 10) return v.toFixed(Math.min(dg, 2));
  if (a >= 1) return v.toFixed(Math.min(dg, 3));
  if (a >= 0.01) return v.toFixed(4);
  if (a >= 0.0001) return v.toFixed(6);
  return v.toPrecision(4);
}

export class Candles {
  constructor(canvas) {
    this.el = canvas;
    this.ctx = canvas.getContext('2d');
    this.data = null;
    this.hover = null;
    this._raf = 0;
    this.w = 1; this.h = 1; this.dpr = 1;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const r = this.el.getBoundingClientRect();
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    /* CSS 크기를 정수로 고정 — 소수 폭이면 비트맵이 비정수 배율로 다시 그려져 글자가 벌어진다 */
    this.el.style.width = this.w + 'px';
    this.el.style.height = this.h + 'px';
    this.el.width = Math.round(this.w * dpr);
    this.el.height = Math.round(this.h * dpr);
    this.dpr = dpr;
    this.draw();
  }

  setData(d) { this.data = d; this.draw(); }
  setHover(h) {
    if (this.hover === h) return;
    this.hover = h;
    this.requestDraw();
  }

  requestDraw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); });
  }

  layout() {
    const padR = this._padR || (this.w < 620 ? 56 : 64), padB = 22, padT = this.w < 620 ? 52 : 54;
    const inset = Math.max(0, this.data?.inset || 0);
    const padL = 10 + inset;
    const plotW = this.w - padR - padL;
    const plotH = this.h - padB - padT;
    return { padR, padB, padT, padL, plotW, plotH };
  }

  draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const W = this.w, H = this.h;
    ctx.setTransform(this.dpr || 1, 0, 0, this.dpr || 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);

    const d = this.data;
    if (!d || !d.candles || !d.candles.length) return;

    /* 가격 축 폭 — 라벨이 길어지면(밈코인) 플롯을 밀어낸다. data/폭이 바뀔 때만 잰다 */
    if (this._padKey !== d || this._padW !== this.w) {
      const dgx = d.digits ?? 2;
      ctx.font = FONT(500, 10);
      let labelW = 0;
      for (const b of d.candles.slice(-160)) {
        labelW = Math.max(labelW, ctx.measureText(shortPrice(b.h, dgx)).width, ctx.measureText(shortPrice(b.l, dgx)).width);
      }
      if (d.price != null) labelW = Math.max(labelW, ctx.measureText(shortPrice(d.price, dgx)).width);
      this._padR = Math.max(this.w < 620 ? 50 : 56, Math.round(labelW) + 16);
      this._padKey = d;
      this._padW = this.w;
    }

    const { padR, padT, padL, plotW, plotH } = this.layout();
    if (plotW < 60 || plotH < 50) return;

    const all = d.candles;
    const visible = Math.max(40, Math.min(150, Math.floor(plotW / 7.2)));
    const off = Math.max(0, all.length - visible);
    const bars = all.slice(off);
    const slot = plotW / bars.length;

    const levels = [
      d.levels?.entry != null ? { v: d.levels.entry, color: C.entry, label: '진입' } : null,
      d.levels?.stop != null ? { v: d.levels.stop, color: C.stop, label: '손절' } : null,
      d.levels?.tp1 != null ? { v: d.levels.tp1, color: C.tp, label: '1차' } : null,
      d.levels?.tp2 != null ? { v: d.levels.tp2, color: C.tp, label: '2차' } : null,
    ].filter(Boolean);

    let lo = Infinity, hi = -Infinity;
    for (const b of bars) { if (b.l < lo) lo = b.l; if (b.h > hi) hi = b.h; }
    for (const lv of levels) { if (lv.v < lo) lo = lv.v; if (lv.v > hi) hi = lv.v; }
    if (d.price) { if (d.price < lo) lo = d.price; if (d.price > hi) hi = d.price; }
    let range = hi - lo;
    if (!(range > 0)) range = Math.max(hi * 0.01, 1e-9);
    const gap = range * 0.09;
    lo -= gap; hi += gap;
    range = hi - lo;

    const yOf = v => padT + (hi - v) / range * plotH;
    const xOf = i => padL + (i + 0.5) * slot;
    const dg = d.digits ?? 2;

    /* 그리드 */
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    const rows = 4;
    for (let i = 0; i <= rows; i++) {
      const y = Math.round(padT + (plotH / rows) * i) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
    }
    const cols = Math.max(2, Math.min(6, Math.floor(plotW / 130)));
    for (let i = 0; i <= cols; i++) {
      const x = Math.round(padL + (plotW / cols) * i) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
    }

    /* 가격 눈금 */
    ctx.fillStyle = C.axis;
    ctx.font = FONT(500, 10);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let priceY = null;
    if (d.price) priceY = Math.max(padT + 1, Math.min(padT + plotH - 1, yOf(d.price)));
    for (let i = 0; i <= rows; i++) {
      const v = hi - (range / rows) * i;
      const y = Math.round(padT + (plotH / rows) * i);
      if (priceY !== null && Math.abs(y - priceY) < 17) continue;   // 현재가 알약과 겹치면 비운다
      ctx.fillText(shortPrice(v, dg), Math.round(W - padR + 8), y);
    }

    /* 시간 눈금 */
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = Math.max(1, Math.floor(bars.length / (this.w < 620 ? 4 : 5)));
    let prevDay = null;
    for (let i = 0; i < bars.length; i += step) {
      const dt = new Date(bars[i].t + (d.tfMs || 900000) - 1);
      const dayKey = `${dt.getMonth()}-${dt.getDate()}`;
      let label;
      if (d.tf === '15m') label = (prevDay !== null && prevDay !== dayKey) ? `${dt.getMonth() + 1}/${dt.getDate()}` : `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
      else label = `${dt.getMonth() + 1}/${dt.getDate()} ${pad2(dt.getHours())}시`;
      prevDay = dayKey;
      ctx.fillStyle = C.axis;
      ctx.fillText(label, Math.round(Math.min(Math.max(xOf(i), 24), W - padR - 20)), Math.round(padT + plotH + 6));
    }

    /* 범례 — 플롯 위쪽 띠에 그린다(시간축과 겹치지 않게) */
    if (W >= 430) {
      const items = [
        ['#2f6df6', '진입'], ['#e8546a', '손절'], ['#12a56b', '익절'], ['#bcc9da', 'EMA200'],
      ];
      ctx.font = FONT(500, 9.5);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      let lx = padL + 4;
      const ly = padT - 22;
      for (const [col, label] of items) {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = .85;
        ctx.lineWidth = 1.4;
        if (label !== 'EMA200') ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 12, ly); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#9aa5b4';
        ctx.fillText(label, lx + 16, ly + .5);
        lx += 16 + ctx.measureText(label).width + 12;
      }
    }

    /* 플롯 영역 클립 — 시리즈가 축/여백으로 새지 않게 */
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT - 1, plotW, plotH + 2);
    ctx.clip();

    /* EMA200 */
    if (d.ema) {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < bars.length; i++) {
        const v = d.ema[off + i];
        if (v == null) { started = false; continue; }
        const x = xOf(i), y = yOf(v);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = C.ema;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    /* 캔들 */
    const bodyW = Math.max(1.4, slot * 0.62);
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const x = Math.round(xOf(i)) + .5;
      const up = b.c >= b.o;
      const col = up ? C.up : C.dn;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, Math.min(1.4, slot * 0.14));
      ctx.beginPath();
      ctx.moveTo(x, yOf(b.h));
      ctx.lineTo(x, yOf(b.l));
      ctx.stroke();
      const top = Math.min(yOf(b.o), yOf(b.c));
      const hgt = Math.max(1.2, Math.abs(yOf(b.c) - yOf(b.o)));
      ctx.fillStyle = col;
      ctx.fillRect(x - bodyW / 2, top, bodyW, hgt);
    }

    /* 진입 · 손절 · 익절 — 선을 먼저, 라벨을 나중에(선이 라벨을 덮지 않게) */
    const placed = [];
    if (d.price) placed.push(Math.max(padT + 9, Math.min(padT + plotH - 9, yOf(d.price))));
    const lvY = [];
    for (const lv of levels) {
      let y = yOf(lv.v);
      y = Math.max(padT + 9, Math.min(padT + plotH - 9, y));
      while (placed.some(p => Math.abs(p - y) < 19)) y += 19;
      if (y > padT + plotH - 8) y = padT + plotH - 8;
      placed.push(y);
      lvY.push(y);

      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = lv.color;
      ctx.globalAlpha = .6;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + .5); ctx.lineTo(W - padR, Math.round(y) + .5); ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < levels.length; i++) {
      const lv = levels[i], y = lvY[i];
      const text = `${lv.label} ${shortPrice(lv.v, dg)}`;
      ctx.font = FONT(600, 9.5);
      const tw = ctx.measureText(text).width;
      const bw = tw + 12, bh = 16;
      const bx = padL + 6, by = y - bh / 2;
      ctx.fillStyle = '#fff';
      rr(ctx, bx, by, bw, bh, 5); ctx.fill();
      ctx.strokeStyle = lv.color; ctx.globalAlpha = .26; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = lv.color;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 6, y + .5);
    }

    ctx.restore();

    /* 현재가 */
    if (d.price) {
      const y = Math.max(padT + 1, Math.min(padT + plotH - 1, yOf(d.price)));
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = 'rgba(15,26,42,.26)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, Math.round(y) + .5); ctx.lineTo(W - padR, Math.round(y) + .5); ctx.stroke();
      ctx.restore();

      const text = shortPrice(d.price, dg);
      ctx.font = FONT(650, 10);
      const tw = ctx.measureText(text).width;
      const bw = Math.min(tw + 14, padR - 6), bh = 18;
      const bx = W - padR + 3;
      ctx.fillStyle = C.ink;
      rr(ctx, bx, y - bh / 2, bw, bh, 5); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 7, y + .5);
    }

    /* 크로스헤어 */
    if (this.hover && this.hover.i >= 0 && this.hover.i < bars.length) {
      const i = this.hover.i;
      const x = xOf(i);
      const b = bars[i];
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = C.cross;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + .5, padT); ctx.lineTo(Math.round(x) + .5, padT + plotH); ctx.stroke();
      ctx.restore();

      const dt = new Date(b.t);
      const t = `${pad2(dt.getMonth() + 1)}/${pad2(dt.getDate())} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
      const lines = [['시가', shortPrice(b.o, dg)], ['고가', shortPrice(b.h, dg)], ['저가', shortPrice(b.l, dg)], ['종가', shortPrice(b.c, dg)]];
      const bw = 118, bh = 18 * lines.length + 22;
      let bx = x + 12;
      if (bx + bw > W - padR - 4) bx = x - bw - 12;
      bx = Math.max(padL + 4, bx);
      const by = padT + 8;
      ctx.fillStyle = 'rgba(255,255,255,.97)';
      rr(ctx, bx, by, bw, bh, 8); ctx.fill();
      ctx.strokeStyle = '#e6ebf2'; ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.axis; ctx.font = FONT(500, 9.5);
      ctx.fillText(t, bx + 9, by + 12);
      let yy = by + 28;
      for (const [k, v] of lines) {
        ctx.fillStyle = C.axis; ctx.font = FONT(500, 9.5);
        ctx.fillText(k, bx + 9, yy);
        ctx.fillStyle = C.ink; ctx.font = FONT(600, 10);
        ctx.textAlign = 'right';
        ctx.fillText(v, bx + bw - 9, yy);
        ctx.textAlign = 'left';
        yy += 18;
      }
    }
  }

  /** 화면 좌표 → 봉 인덱스 */
  hitTest(px) {
    const d = this.data;
    if (!d || !d.candles || !d.candles.length) return null;
    const { padT, padL, plotW, plotH } = this.layout();
    if (px < padL || px > this.w - this.layout().padR) return null;
    const visible = Math.max(40, Math.min(150, Math.floor(plotW / 7.2)));
    const off = Math.max(0, d.candles.length - visible);
    const bars = d.candles.slice(off);
    const slot = plotW / bars.length;
    const i = Math.floor((px - padL) / slot);
    if (i < 0 || i >= bars.length) return null;
    if (plotH < 50) return null;
    return { i, bar: bars[i] };
  }

  /** 차트 그리드 위에서 상세 카드가 가리는 폭(데스크톱) — 여백용 */
  static get GUTTER() { return 64; }
}
