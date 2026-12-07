/* ==========================================================
   실시간 공개 시세 — OKX → Bitget → Gate 순서로 붙는다.
   (전부 공개 API · 키 없음 · 브라우저 CORS 허용 확인됨)
   ========================================================== */

export const SYMBOLS = [
  'BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'SUI', 'ADA', 'LINK', 'AVAX',
  'XLM', 'TRX', 'DOT', 'LTC', 'BCH', 'NEAR', 'APT', 'ARB', 'OP', 'PEPE',
  'WIF', 'SHIB', 'BONK', 'FLOKI', 'SEI', 'TIA', 'INJ', 'FIL', 'ATOM', 'WLD',
  'UNI', 'AAVE', 'TAO', 'ENA',
];

export const NAMES = {
  BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', DOGE: 'Dogecoin',
  BNB: 'BNB', SUI: 'Sui', ADA: 'Cardano', LINK: 'Chainlink', AVAX: 'Avalanche',
  TON: 'Toncoin', TRX: 'TRON', DOT: 'Polkadot', LTC: 'Litecoin', BCH: 'Bitcoin Cash',  NEAR: 'NEAR', APT: 'Aptos', ARB: 'Arbitrum', OP: 'Optimism', PEPE: 'Pepe',
  WIF: 'dogwifhat', SHIB: 'Shiba Inu', BONK: 'Bonk', FLOKI: 'Floki', SEI: 'Sei',
  TIA: 'Celestia', INJ: 'Injective', FIL: 'Filecoin', ATOM: 'Cosmos', WLD: 'Worldcoin',
  XLM: 'Stellar', UNI: 'Uniswap', AAVE: 'Aave', TAO: 'Bittensor', ENA: 'Ethena',
};

const TF_MS = { '15m': 900000, '1H': 3600000, '4H': 14400000 };

/* ---------- HTTP ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 전역 페이서 — OKX 공개 API 한도(40회/2초) 아래로 요청 시작 간격을 벌린다 */
let nextSlot = 0;
const MIN_GAP = 55;   // ms ≈ 18 req/s
function pace() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP;
  return at > now ? sleep(at - now) : Promise.resolve();
}

async function getJSON(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    await pace();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 11000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store', mode: 'cors' });
      if (res.status === 429) { await sleep(1200 + i * 900); lastErr = new Error('429'); continue; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (i + 1 < tries) await sleep(500 + i * 600);
    } finally { clearTimeout(timer); }
  }
  throw lastErr || new Error('network');
}

/* ---------- OKX ---------- */
const okx = {
  id: 'okx', label: 'OKX', quote: 'USDT',
  inst: s => `${s}-USDT-SWAP`,
  async tickers() {
    const j = await getJSON('https://www.okx.com/api/v5/market/tickers?instType=SWAP');
    if (!j || j.code !== '0' || !Array.isArray(j.data)) throw new Error('okx tickers');
    const map = new Map();
    const want = new Set(SYMBOLS.map(s => `${s}-USDT-SWAP`));
    for (const t of j.data) {
      if (!want.has(t.instId)) continue;
      const sym = t.instId.split('-')[0];
      const last = Number(t.last);
      const open = Number(t.open24h);
      map.set(sym, {
        symbol: sym, inst: t.instId, last,
        chg: open > 0 ? (last / open - 1) * 100 : null,
        vol: Number(t.volCcy24h || 0) * last,
      });
    }
    return map;
  },
  async candles(sym, tf, limit) {
    const inst = this.inst(sym);
    const rows = [];
    const seen = new Set();
    let after = null;
    for (let page = 0; page < 4 && rows.length < limit; page++) {
      let url = `https://www.okx.com/api/v5/market/candles?instId=${inst}&bar=${encodeURIComponent(tf)}&limit=300`;
      if (after) url += `&after=${after}`;
      let j;
      try { j = await getJSON(url); } catch (e) { break; }
      if (!j || j.code !== '0' || !Array.isArray(j.data) || !j.data.length) break;
      let grew = false;
      for (const r of j.data) {
        const t = Number(r[0]);
        if (seen.has(t)) continue;
        seen.add(t);
        rows.push({ t, o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] });
        grew = true;
      }
      if (!grew || j.data.length < 300) break;
      after = Math.min(...j.data.map(r => Number(r[0])));
    }
    rows.sort((a, b) => a.t - b.t);
    return rows;
  },
};

/* ---------- Bitget ---------- */
const bitget = {
  id: 'bitget', label: 'Bitget', quote: 'USDT',
  inst: s => `${s}USDT`,
  async tickers() {
    const j = await getJSON('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES');
    if (!j || j.code !== '00000' || !Array.isArray(j.data)) throw new Error('bitget tickers');
    const map = new Map();
    const want = new Set(SYMBOLS);
    for (const t of j.data) {
      const sym = String(t.symbol || '').replace(/USDT$/, '');
      if (!want.has(sym)) continue;
      const last = Number(t.lastPr);
      const chg = Number(t.change24h);
      map.set(sym, {
        symbol: sym, inst: t.symbol, last,
        chg: Number.isFinite(chg) ? chg * 100 : null,
        vol: Number(t.quoteVolume || t.usdtVolume || 0),
      });
    }
    return map;
  },
  async candles(sym, tf, limit) {
    const url = `https://api.bitget.com/api/v2/mix/market/candles?symbol=${sym}USDT&productType=USDT-FUTURES&granularity=${encodeURIComponent(tf)}&limit=${Math.min(1000, limit)}`;
    const j = await getJSON(url);
    if (!j || j.code !== '00000' || !Array.isArray(j.data)) return [];
    return j.data.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }))
      .sort((a, b) => a.t - b.t);
  },
};

/* ---------- Gate ---------- */
const gate = {
  id: 'gate', label: 'Gate.io', quote: 'USDT',
  inst: s => `${s}_USDT`,
  async tickers() {
    const j = await getJSON('https://api.gateio.ws/api/v4/futures/usdt/tickers');
    if (!Array.isArray(j)) throw new Error('gate tickers');
    const map = new Map();
    const want = new Set(SYMBOLS.map(s => `${s}_USDT`));
    for (const t of j) {
      if (!want.has(t.contract)) continue;
      const sym = t.contract.replace('_USDT', '');
      map.set(sym, {
        symbol: sym, inst: t.contract, last: Number(t.last),
        chg: Number(t.change_percentage),
        vol: Number(t.volume_24h_settle || t.volume_24h_quote || 0),
      });
    }
    return map;
  },
  async candles(sym, tf, limit) {
    const gtf = tf === '1H' ? '1h' : tf === '4H' ? '4h' : '15m';
    const url = `https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${sym}_USDT&interval=${gtf}&limit=${Math.min(1000, limit)}`;
    const j = await getJSON(url);
    if (!Array.isArray(j)) return [];
    return j.map(r => ({ t: r.t * 1000, o: +r.o, h: +r.h, l: +r.l, c: +r.c, v: +r.v }))
      .sort((a, b) => a.t - b.t);
  },
};

const PROVIDERS = [okx, bitget, gate];

export const feed = {
  provider: null,
  async connect() {
    let lastErr;
    for (const p of PROVIDERS) {
      try {
        const t = await p.tickers();
        if (t && t.size) { this.provider = p; return p; }
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('시세 연결 실패');
  },
  async tickers() {
    if (!this.provider) await this.connect();
    return this.provider.tickers();
  },
  async candles(sym, tf, limit = 400) {
    if (!this.provider) await this.connect();
    const rows = await this.provider.candles(sym, tf, limit);
    return rows.filter(r => Number.isFinite(r.o) && Number.isFinite(r.c) && r.c > 0);
  },
  get label() { return this.provider ? this.provider.label : '—'; },
  get tfMs() { return TF_MS; },
};
