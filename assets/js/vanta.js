/* ==========================================================
   VANTA — 단타 · 상승장 눌림 롱 (15분 눌림 → 6조건)
   원본: work/Trade-auto (Rust) · repos_bitback/src/beginner.py
   ========================================================== */
import { ema, rsi, atr, emaGapPct, dailyVolPct, ret24hPct, priceDigits } from './indicators.js';

export const CFG = {
  rsiN: 14,
  rsiLevel: 25.0,          // 15분 RSI 가 이 아래로 눌리면 롱 트리거
  htfGapMinPct: 5.0,       // 코인 4시간봉 EMA200 대비 +5% 이상
  btcGapMinPct: 0.0,       // 비트 4시간봉 EMA200 위
  minDailyVolPct: 4.75,    // 최근 7일 하루 변동성
  minRet24hPct: -8.0,      // 24시간 -8% 넘게 빠진 코인은 롱 금지
  tpMarginPct: 10.0,       // 익절 — 증거금 +10% (10배 기준 가격 +1.0%)
  stopMarginPct: 6.0,      // 손절 — 증거금 -6% (가격 -0.6%)
  trailStartPct: 15.0,     // 트레일링 시작 — 증거금 +15% (가격 +1.5%)
  refLeverage: 10,         // VANTA 검증 레버리지
  maxHoldHours: 24,
  minBars: 210,
  marginRatio: 0.25,       // 시드의 25%만 투입
  maxLeverage: 5,          // 초보자 상한
};

export const PRICE_TP1_PCT = CFG.tpMarginPct / CFG.refLeverage;      // +1.0%
export const PRICE_TP2_PCT = CFG.trailStartPct / CFG.refLeverage;    // +1.5%
export const PRICE_STOP_PCT = CFG.stopMarginPct / CFG.refLeverage;   // -0.6%

const r2 = (v, d) => Number(v.toFixed(d));

/** 6조건 판정 — bars15 는 확정봉만 */
export function evaluateVanta(bars15, bars4h, btc4h) {
  const cs = bars15 || [];
  if (cs.length < CFG.minBars) {
    return { ok: false, reason: 'candles', active: false, passed: 0, total: 6, checks: [] };
  }
  const closes = cs.map(c => c.c);
  const i = closes.length - 1;
  const e200 = ema(closes, 200)[i];
  const rsiSeries = rsi(closes, CFG.rsiN);
  const rsi15 = rsiSeries[i];
  const htfGap = emaGapPct(bars4h);
  const btcGap = emaGapPct(btc4h);
  const vol = dailyVolPct(cs, 900000);
  const ret24 = ret24hPct(cs, 900000);

  const checks = [];
  const trig = rsi15 !== null && rsi15 < CFG.rsiLevel;
  checks.push({
    key: 'rsi', name: '15분 RSI', ok: trig, value: rsi15,
    detail: rsi15 === null ? '계산 불가' : `${rsi15.toFixed(1)} (${CFG.rsiLevel} 이하)`,
  });

  const trendOk = !!e200 && closes[i] > e200;
  checks.push({
    key: 'trend', name: '15분 추세', ok: trendOk, value: e200 ? (closes[i] / e200 - 1) * 100 : null,
    detail: e200 ? `EMA200 ${trendOk ? '위' : '아래'} ${((closes[i] / e200 - 1) * 100).toFixed(2)}%` : '계산 불가',
  });

  const htfOk = htfGap !== null && htfGap >= CFG.htfGapMinPct;
  checks.push({
    key: 'htf', name: '4시간 추세', ok: htfOk, value: htfGap,
    detail: htfGap === null ? '4시간봉 부족' : `EMA200 ${htfGap >= 0 ? '+' : ''}${htfGap.toFixed(1)}%`,
  });

  const btcOk = btcGap !== null && btcGap >= CFG.btcGapMinPct;
  checks.push({
    key: 'btc', name: '비트 추세', ok: btcOk, value: btcGap,
    detail: btcGap === null ? '비트 시세 없음' : `EMA200 ${btcGap >= 0 ? '+' : ''}${btcGap.toFixed(1)}%`,
  });

  const volOk = vol !== null && vol >= CFG.minDailyVolPct;
  checks.push({
    key: 'vol', name: '하루 변동성', ok: volOk, value: vol,
    detail: vol === null ? '계산 불가' : `${vol.toFixed(1)}%`,
  });

  const retOk = ret24 !== null && ret24 >= CFG.minRet24hPct;
  checks.push({
    key: 'ret', name: '24시간 등락', ok: retOk, value: ret24,
    detail: ret24 === null ? '계산 불가' : `${ret24 >= 0 ? '+' : ''}${ret24.toFixed(1)}%`,
  });

  const passed = checks.filter(c => c.ok).length;
  return {
    ok: true, active: passed === checks.length, checks, passed, total: checks.length,
    rsi: rsi15, rsiSeries, htfGap, btcGap, dailyVol: vol, ret24, triggerLevel: CFG.rsiLevel,
  };
}

/** 미충족 조건이 진입 기준에서 얼마나 먼지 (0 = 지금, 최대 6) */
export function signalGap(sig) {
  if (!sig || !sig.ok) return 99;
  let gap = 0;
  const add = p => Math.max(0, Math.min(1, p));
  for (const c of sig.checks) {
    if (c.ok) continue;
    const v = c.value;
    if (v === null || v === undefined) { gap += 1; continue; }
    if (c.key === 'rsi') gap += add((v - (sig.triggerLevel || 25)) / 10);
    else if (c.key === 'trend') gap += add(-v / 1);
    else if (c.key === 'htf') gap += add((5 - v) / 5);
    else if (c.key === 'btc') gap += add(-v / 1);
    else if (c.key === 'vol') gap += add((4.75 - v) / 4.75);
    else if (c.key === 'ret') gap += add((-8 - v) / 8);
    else gap += 1;
  }
  return gap;
}

/** 신뢰도 % — 조건 충족(70) + 남은 거리(30) */
export function confidence(sig, gap) {
  if (!sig || !sig.ok) return null;
  const passedPart = (sig.passed / sig.total) * 70;
  const distPart = 30 * (1 - Math.min(gap, 6) / 6);
  return Math.round(Math.max(0, Math.min(100, passedPart + distPart)));
}

/** 변동폭 기반 레버리지 — 초보자 상한 5배 */
export function leverageFor(atrPct) {
  let lev;
  if (atrPct <= 0.8) lev = 5;
  else if (atrPct <= 1.5) lev = 4;
  else if (atrPct <= 2.5) lev = 3;
  else lev = 2;
  return Math.max(2, Math.min(lev, CFG.maxLeverage));
}

/** 차트 1종 → 진입·손절·익절 (beginner.build_beginner_setup 이식) */
export function buildSetup(symbol, bars15, bars4h, btc4h, ticker) {
  if (!ticker || !symbol) return null;
  const cs = (bars15 || []).slice(0, -1);          // 확정봉만
  if (cs.length < CFG.minBars) return null;
  const price = Number(ticker.last || 0);
  if (!(price > 0)) return null;
  const sig = evaluateVanta(cs, bars4h, btc4h);
  if (!sig.ok) return null;

  const closes = cs.map(c => c.c);
  const atrV = atr(cs, 14);
  if (!(atrV > 0)) return null;
  const lastClose = closes[closes.length - 1];
  const atrPct = atrV / price * 100;
  const lev = leverageFor(atrPct);

  let entryRef, entryMode;
  if (sig.active) { entryRef = lastClose; entryMode = 'now'; }
  else { entryRef = Math.min(price, lastClose) - 0.25 * atrV; entryMode = 'wait'; }
  if (!(entryRef > 0)) return null;

  const support = Math.min(...cs.slice(-8).map(c => c.l)) - 0.2 * atrV;
  const resistance = Math.max(...cs.slice(-24).map(c => c.h));
  const structDist = entryRef - support;
  const capDist = entryRef * PRICE_STOP_PCT / 100;
  let stopDist = structDist <= 0 ? capDist : Math.min(capDist, structDist);
  stopDist = Math.max(stopDist, 0.5 * atrV);
  stopDist = Math.min(stopDist, entryRef * 0.03);
  if (!(stopDist > 0)) return null;

  const dg = priceDigits(price);
  const entry = r2(entryRef, dg);
  const stop = r2(entryRef - stopDist, dg);
  const tp1 = r2(entryRef * (1 + PRICE_TP1_PCT / 100), dg);
  const tp2 = r2(entryRef * (1 + PRICE_TP2_PCT / 100), dg);
  if (Math.min(entry, stop, tp1, tp2) <= 0) return null;
  if (!(stop < entry && entry < tp1 && tp1 < tp2)) return null;

  const gap = signalGap(sig);
  const conf = confidence(sig, gap);
  const state = (sig.active || (sig.passed >= 5 && gap <= 1.1)) ? 'soon'
    : (sig.passed >= 4 && gap <= 2.6) ? 'wait' : 'watch';

  return {
    ok: true, symbol, digits: dg, price, chg24h: ticker.chg,
    signal: sig, gap, confidence: conf, state,
    entry, entryMode, stop, tp1, tp2,
    riskPct: (entry - stop) / entry * 100,
    rr: (tp2 - entry) / Math.max(entry - stop, 1e-9),
    support, resistance,
    atr: atrV, atrPct, leverage: lev, marginRatio: CFG.marginRatio,
    maxHoldHours: CFG.maxHoldHours,
  };
}
