/* ==========================================================
   BITBACK Radar — 화면
   ========================================================== */
import { feed, SYMBOLS, NAMES } from './api.js';
import { buildSetup } from './vanta.js';
import { ema, priceDigits, fmtPrice } from './indicators.js';
import { Candles, shortPrice } from './chart.js';

const $ = s => document.querySelector(s);

const S = {
  coins: new Map(),
  cards: new Map(),
  order: [],
  filter: 'all',
  sort: 'conf',
  q: '',
  selected: null,
  tf: '15m',
  scanning: false,
  scannedOnce: false,
  lastScanAt: 0,
  btc4h: null,
  btc4hAt: 0,
  chart1h: new Map(),
  detailOpen: false,
  userTouched: false,
  autoPicked: false,
  scanToken: 0,
};

const isMobile = () => window.matchMedia('(max-width: 940px)').matches;

const el = {
  list: $('#list'),
  chips: $('#chips'),
  search: $('#search'),
  sort: $('#sort'),
  cAll: $('#cAll'), cSoon: $('#cSoon'), cWait: $('#cWait'), cWatch: $('#cWatch'),
  scopeLabel: $('#scopeLabel'), scopeCount: $('#scopeCount'),
  footFeed: $('#footFeed'), footTime: $('#footTime'),
  winStatus: $('#winStatus'), winStatusText: $('#winStatusText'),
  detail: $('#detail'), detailBody: $('#detailBody'), detailClose: $('#detailClose'),
  backdrop: $('#backdrop'),
  chart: $('#chart'), chartEmpty: $('#chartEmpty'),
  tfSeg: $('#tfSeg'), rescan: $('#rescan'),
};

const chart = new Candles(el.chart);

/* ---------- 숫자·시간 ---------- */
const pad2 = n => String(n).padStart(2, '0');

function pct(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(d)}%`;
}

function compactUsd(v) {
  if (!v || !Number.isFinite(v)) return '—';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

function clock(ts = Date.now(), withSec = true) {
  const d = new Date(ts);
  return withSec
    ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
    : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function statusScan(done, total) {
  el.winStatus.classList.remove('live', 'err');
  el.winStatusText.textContent = `스캔 ${done}/${total}`;
}
function statusLive() {
  el.winStatus.classList.add('live');
  el.winStatus.classList.remove('err');
  el.winStatusText.textContent = `실시간 · ${clock(S.lastScanAt)}`;
}
function statusError(msg) {
  el.winStatus.classList.remove('live');
  el.winStatus.classList.add('err');
  el.winStatusText.textContent = msg;
}

/* ---------- 코인 ---------- */
function ensureCoin(sym) {
  if (!S.coins.has(sym)) {
    S.coins.set(sym, {
      sym, name: NAMES[sym] || sym,
      ticker: null, setup: null, err: null,
      confirmed: null, rsiSeries: null,
      candles15: null, candles15At: 0, candles4h: null, candles4hAt: 0,
    });
  }
  return S.coins.get(sym);
}

function avatarHTML(sym) {
  return `<div class="avatar"><img src="https://assets.coincap.io/assets/icons/${sym.toLowerCase()}@2x.png" alt="" data-sym="${sym}" onerror="__avatarFallback(this)"></div>`;
}

window.__avatarFallback = img => {
  const span = document.createElement('span');
  span.className = 'letter';
  span.textContent = (img.dataset.sym || '?').slice(0, 4);
  img.replaceWith(span);
};

/* ---------- 카드 ---------- */
function makeCard(sym) {
  const c = document.createElement('div');
  c.className = 'card';
  c.dataset.sym = sym;
  c.setAttribute('role', 'option');
  c.innerHTML = `
    <div class="avatar"><img alt="" loading="lazy"></div>
    <div class="card-main">
      <div class="card-top">
        <span class="card-sym">${sym}</span>
        <span class="card-quote">USDT</span>
      </div>
      <div class="card-sub">
        <span class="card-chg">—</span>
        <span class="card-mid">·</span>
        <span class="card-rsi">—</span>
        <span class="card-mid">·</span>
        <span class="card-vol">—</span>
      </div>
    </div>
    <div class="card-right">
      <span class="lbl">신뢰도</span>
      <span class="val dim">—</span>
    </div>`;
  const img = c.querySelector('img');
  img.src = `https://assets.coincap.io/assets/icons/${sym.toLowerCase()}@2x.png`;
  img.addEventListener('error', () => {
    img.replaceWith(Object.assign(document.createElement('span'), {
      className: 'letter', textContent: sym.slice(0, 4),
    }));
  }, { once: true });
  c.addEventListener('click', () => { S.userTouched = true; select(sym, true); });
  return c;
}

function updateCard(sym) {
  const coin = S.coins.get(sym);
  const card = S.cards.get(sym);
  if (!coin || !card) return;
  const t = coin.ticker;
  const chg = card.querySelector('.card-chg');
  if (t) {
    chg.textContent = pct(t.chg);
    chg.className = 'card-chg ' + (t.chg >= 0 ? 'up' : 'down');
    card.querySelector('.card-vol').textContent = compactUsd(t.vol);
  }
  const val = card.querySelector('.val');
  if (coin.setup) {
    val.textContent = `${coin.setup.confidence}%`;
    val.className = 'val';
    val.style.color = confColor(coin.setup.confidence);
  } else {
    val.textContent = '—';
    val.className = 'val dim';
    val.style.color = '';
  }
  const rsiEl = card.querySelector('.card-rsi');
  const rsi = coin.setup?.signal?.rsi;
  rsiEl.textContent = rsi === null || rsi === undefined ? 'RSI —' : `RSI ${rsi.toFixed(1)}`;
  rsiEl.classList.toggle('hot', rsi !== null && rsi !== undefined && rsi < 25);
  card.classList.toggle('sel', S.selected === sym);
  card.setAttribute('aria-selected', S.selected === sym ? 'true' : 'false');
}

function confColor(c) {
  if (c >= 85) return '#2f6df6';
  if (c >= 70) return '#3f7ff0';
  if (c >= 50) return '#667085';
  return '#a9b4c3';
}

/* ---------- 정렬·필터 ---------- */
function matches(coin) {
  if (S.q) {
    const q = S.q.toLowerCase();
    if (!(coin.sym.toLowerCase().includes(q) || coin.name.toLowerCase().includes(q))) return false;
  }
  if (S.filter === 'all') return true;
  const st = coin.setup ? coin.setup.state : 'watch';
  return st === S.filter;
}

function sortCoins(list) {
  const val = c => {
    if (S.sort === 'chg') return Math.abs(c.ticker?.chg ?? 0);
    if (S.sort === 'vol') return c.ticker?.vol ?? 0;
    return c.setup ? c.setup.confidence : -1;
  };
  return list.slice().sort((a, b) => {
    if (S.sort === 'conf') {
      const av = a.setup ? a.setup.confidence : -1;
      const bv = b.setup ? b.setup.confidence : -1;
      if (bv !== av) return bv - av;
      const ag = a.setup ? a.setup.gap : 99;
      const bg = b.setup ? b.setup.gap : 99;
      if (Math.abs(ag - bg) > 0.05) return ag - bg;
      // 같은 신뢰도면 트리거(15분 RSI)에 가까운 순
      const ar = a.setup?.signal?.rsi ?? 999;
      const br = b.setup?.signal?.rsi ?? 999;
      if (ar !== br) return ar - br;
      return (b.ticker?.vol ?? 0) - (a.ticker?.vol ?? 0);
    }
    return val(b) - val(a);
  });
}

function renderList() {
  const shown = sortCoins([...S.coins.values()].filter(matches));
  S.order = shown.map(c => c.sym);
  const frag = document.createDocumentFragment();
  for (const c of shown) {
    let node = S.cards.get(c.sym);
    if (!node) { node = makeCard(c.sym); S.cards.set(c.sym, node); }
    frag.appendChild(node);
  }
  el.list.replaceChildren(frag);
  for (const sym of S.order) updateCard(sym);

  if (!shown.length) {
    const d = document.createElement('div');
    d.className = 'empty';
    const label = { all: '전체', soon: '진입 임박', wait: '눌림 대기', watch: '관망' }[S.filter];
    d.innerHTML = S.q
      ? '검색 결과가 없어요'
      : S.filter === 'all' ? '아직 스캔한 코인이 없어요' : `${label} 상태인 코인이 없어요`;
    const btc = [...S.coins.values()].find(c => c.setup)?.setup.signal.checks.find(c => c.key === 'btc');
    if (btc && !btc.ok) d.innerHTML += '<br><span style="color:#b3bcc9">비트 4시간 EMA200 이탈 · 롱 신호 대기</span>';
    el.list.appendChild(d);
  }
  updateCounts();
}

function updateCounts() {
  let soon = 0, wait = 0, watch = 0, ready = 0;
  for (const c of S.coins.values()) {
    if (!c.ticker) continue;
    ready++;
    if (!c.setup || c.setup.state === 'watch') watch++;
    else if (c.setup.state === 'soon') soon++;
    else wait++;
  }
  el.cAll.textContent = ready;
  el.cSoon.textContent = soon;
  el.cWait.textContent = wait;
  el.cWatch.textContent = watch;
  el.scopeLabel.textContent = { all: '전체', soon: '진입 임박', wait: '눌림 대기', watch: '관망' }[S.filter];
  el.scopeCount.textContent = `총 ${S.order.length}종`;
}

/* ---------- 상세 카드 ---------- */
function select(sym, open = true) {
  if (S.selected && S.cards.get(S.selected)) {
    S.cards.get(S.selected).classList.remove('sel');
    S.cards.get(S.selected).setAttribute('aria-selected', 'false');
  }
  S.selected = sym;
  if (S.cards.get(sym)) {
    S.cards.get(sym).classList.add('sel');
    S.cards.get(sym).setAttribute('aria-selected', 'true');
  }
  S.detailOpen = open;
  renderDetail();
  renderChart();
  if (open) setSheet(true);
}

function setSheet(open) {
  el.detail.classList.toggle('open', open);
  const useBackdrop = open && isMobile();
  el.backdrop.classList.toggle('on', useBackdrop);
  S.detailOpen = open;
  renderChart();
}

function renderDetail() {
  const sym = S.selected;
  if (!sym) { el.detail.classList.remove('open'); return; }
  const coin = S.coins.get(sym);
  const scrollTop = el.detailBody.scrollTop;
  el.detailBody.innerHTML = detailHTML(coin);
  el.detailBody.scrollTop = scrollTop;
}

function dirBadge(setup) {
  if (!setup) return '<span class="d-badge">대기</span>';
  if (setup.state === 'soon') return setup.signal.active
    ? '<span class="d-badge now">지금 진입</span>'
    : '<span class="d-badge soon">진입 임박</span>';
  if (setup.state === 'wait') return '<span class="d-badge wait">눌림 대기</span>';
  return '<span class="d-badge">관망</span>';
}

function detailHTML(coin) {
  if (!coin) return '';
  const t = coin.ticker;
  const price = t ? t.last : null;
  const head = `
    <div class="d-coin">
      ${avatarHTML(coin.sym)}
      <div class="d-coin-main">
        <div class="d-coin-name"><b>${coin.sym}</b><span>USDT</span></div>
        <div class="d-coin-price">${price ? `${shortPrice(price, priceDigits(price))} <em style="font-style:normal;color:${(t.chg ?? 0) >= 0 ? 'var(--up)' : 'var(--down)'};font-weight:600">${pct(t.chg)}</em>` : '시세 대기'}</div>
      </div>
      ${dirBadge(coin.setup)}
    </div>`;

  if (!coin.setup) {
    return head + `<div class="empty" style="padding:30px 6px">${coin.err || '시그널 계산 중…'}</div>`;
  }

  const st = coin.setup;
  const dg = st.digits;
  const p = price || st.price;
  const dist = (v, base) => {
    const vv = ((v / base) - 1) * 100;
    return `<em>${vv >= 0 ? '+' : ''}${vv.toFixed(2)}%</em>`;
  };
  const entryNote = st.entryMode === 'now' ? '<em>지금</em>' : dist(st.entry, p);
  const sig = st.signal;

  const rows = `
    <div class="d-rows">
      <div class="d-row"><span class="k"><i class="entry"></i>진입가</span><span class="v">${fmtPrice(st.entry, dg)}${entryNote}</span></div>
      <div class="d-row"><span class="k"><i class="stop"></i>손절가</span><span class="v">${fmtPrice(st.stop, dg)}${dist(st.stop, st.entry)}</span></div>
      <div class="d-row"><span class="k"><i class="tp"></i>1차 익절</span><span class="v">${fmtPrice(st.tp1, dg)}${dist(st.tp1, st.entry)}</span></div>
      <div class="d-row"><span class="k"><i class="tp"></i>2차 익절</span><span class="v">${fmtPrice(st.tp2, dg)}${dist(st.tp2, st.entry)}</span></div>
    </div>`;

  const dir = `
    <div class="d-dir">
      <div>
        <div class="k">추천 방향</div>
        <div class="v">롱 · 격리 ${st.leverage}배 · 시드 ${Math.round(st.marginRatio * 100)}%</div>
      </div>
      <div class="lev">신뢰도 ${st.confidence}%</div>
    </div>`;

  /* 시그널 로그 — 최근 확정 15분봉 */
  const rowsLog = [];
  if (coin.confirmed && coin.rsiSeries) {
    const n = Math.min(7, coin.confirmed.length);
    for (let i = coin.confirmed.length - 1; i >= coin.confirmed.length - n; i--) {
      const b = coin.confirmed[i];
      const r = coin.rsiSeries[i];
      if (b === undefined) continue;
      const dt = new Date(b.t);
      const hot = r !== null && r < sig.triggerLevel;
      rowsLog.push(`<tr class="${hot ? 'sig' : ''}">
        <td class="t">${pad2(dt.getHours())}:${pad2(dt.getMinutes())}</td>
        <td class="c">${shortPrice(b.c, dg)}</td>
        <td class="r ${hot ? 'hot' : 'calm'}">${r === null || r === undefined ? '—' : r.toFixed(1)}</td>
      </tr>`);
    }
  }
  const log = `
    <div class="d-sec"><h3>시그널 로그</h3><span class="r">최신순</span></div>
    <table class="logtab">
      <thead><tr><th>시각</th><th>종가</th><th>RSI</th></tr></thead>
      <tbody>${rowsLog.join('') || '<tr><td colspan="3" style="color:#b3bcc9">봉 데이터 없음</td></tr>'}</tbody>
    </table>`;

  /* 조건 6 */
  const conds = sig.checks.map(c => `
    <div class="cond ${c.ok ? 'ok' : 'no'}">
      <span class="ct">${c.name}</span>
      <span class="cv">${condValue(c)}</span>
    </div>`).join('');

  const condBlock = `
    <div class="d-sec"><h3>조건 ${sig.passed}/${sig.total}</h3><span class="r">VANTA 눌림목</span></div>
    <div class="conds">${conds}</div>`;

  const blocker = sig.checks.find(c => !c.ok && (c.key === 'btc' || c.key === 'htf'));
  const hold = !sig.checks.find(c => c.key === 'btc')?.ok
    ? '비트 4시간 EMA200 이탈 · 신규 롱 보류'
    : blocker ? `${blocker.name} 미달 · 진입 대기` : '';
  const note = `<div class="d-note">${hold ? hold + '<br>' : ''}손익비 ${st.rr.toFixed(1)} · 최대 보유 ${st.maxHoldHours}시간 · 참고용</div>`;

  return head + dir + rows + log + condBlock + note;
}

function condValue(c) {
  const v = c.value;
  if (v === null || v === undefined) return '—';
  if (c.key === 'rsi') return v.toFixed(1);
  if (c.key === 'trend') return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  if (c.key === 'vol') return `${v.toFixed(1)}%`;
  if (c.key === 'ret') return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

/* ---------- 차트 ---------- */
async function chartRows(coin, tf) {
  if (tf === '15m') return coin.candles15;
  const cached = S.chart1h.get(coin.sym);
  if (cached && Date.now() - cached.at < 60000) return cached.rows;
  const rows = await feed.candles(coin.sym, '1H', 400);
  S.chart1h.set(coin.sym, { rows, at: Date.now() });
  return rows;
}

async function renderChart() {
  const coin = S.coins.get(S.selected);
  if (!coin || !coin.ticker) { el.chartEmpty.classList.add('on'); chart.setData(null); return; }
  let rows = coin.candles15;
  if (S.tf === '1H') {
    const tfAt = S.tf;
    try { rows = await chartRows(coin, '1H'); } catch (e) { rows = null; }
    if (S.selected !== coin.sym || S.tf !== tfAt) return;   // 그 사이 다른 코인/주기로 바뀌었으면 버린다
  }
  if (!rows || !rows.length) {
    el.chartEmpty.textContent = S.selected ? '차트 불러오는 중…' : '코인을 선택하세요';
    el.chartEmpty.classList.add('on');
    chart.setData(null);
    return;
  }
  el.chartEmpty.classList.remove('on');

  const closes = rows.map(r => r.c);
  const st = coin.setup;
  const inset = (!isMobile() && S.detailOpen)
    ? Math.max(0, el.detail.getBoundingClientRect().right - el.chart.parentElement.getBoundingClientRect().left + 12)
    : 0;
  chart.setData({
    candles: rows,
    ema: ema(closes, 200),
    levels: st ? { entry: st.entry, stop: st.stop, tp1: st.tp1, tp2: st.tp2 } : null,
    price: coin.ticker.last,
    digits: st ? st.digits : priceDigits(coin.ticker.last),
    tf: S.tf,
    tfMs: S.tf === '15m' ? 900000 : 3600000,
    inset,
  });
}

/* ---------- 스캔 ---------- */
function mergeCandles(prev, next, cap = 900) {
  if (!next || !next.length) return prev || [];
  if (!prev || !prev.length) return next.slice(-cap);
  const map = new Map();
  for (const c of prev) map.set(c.t, c);
  for (const c of next) map.set(c.t, c);
  const out = [...map.values()].sort((a, b) => a.t - b.t);
  return out.slice(-cap);
}

async function pool(items, n, fn) {
  let idx = 0;
  const workers = new Array(Math.min(n, items.length)).fill(0).map(async () => {
    while (idx < items.length) {
      const i = idx++;
      try { await fn(items[i], i); } catch (e) { /* 한 코인 실패는 넘어간다 */ }
    }
  });
  await Promise.all(workers);
}

async function scanAll(reason = 'auto') {
  if (S.scanning) return;
  S.scanning = true;
  const token = ++S.scanToken;
  el.rescan.classList.add('spin');
  el.winStatus.classList.remove('err');
  let done = 0;
  statusScan(0, SYMBOLS.length);

  try {
    let tickers;
    try {
      tickers = await feed.tickers();
    } catch (e) {
      await feed.connect();
      tickers = await feed.tickers();
    }
    if (token !== S.scanToken) return;

    for (const [sym, t] of tickers) {
      const c = ensureCoin(sym);
      c.ticker = t;
    }
    el.footFeed.textContent = `${feed.label} 실시간`;
    renderList();

    if (!S.btc4h || Date.now() - S.btc4hAt > 180000) {
      try {
        S.btc4h = await feed.candles('BTC', '4H', 300);
        S.btc4hAt = Date.now();
      } catch (e) { /* 비트 시세가 없으면 조건 하나가 비게 된다 */ }
    }

    if (!S.selected) {
      let topByVol = null;
      for (const [sym, t] of tickers) if (!topByVol || t.vol > topByVol.vol) topByVol = { sym, vol: t.vol };
      if (topByVol) select(topByVol.sym, !isMobile());
    }

    await pool(SYMBOLS, 4, async (sym) => {
      if (token !== S.scanToken) return;
      const coin = ensureCoin(sym);
      if (!coin.ticker) { coin.err = '시세 없음'; return; }
      try {
        const fresh15 = (coin.candles15 && coin.candles15.length >= 260)
          ? await feed.candles(sym, '15m', 300)
          : await feed.candles(sym, '15m', 600);
        coin.candles15 = mergeCandles(coin.candles15, fresh15, 900);
        if (!coin.candles4h || Date.now() - (coin.candles4hAt || 0) > 300000) {
          coin.candles4h = await feed.candles(sym, '4H', 300);
          coin.candles4hAt = Date.now();
        }
        const b15 = coin.candles15;
        const setup = buildSetup(sym, b15, coin.candles4h, S.btc4h, coin.ticker);
        if (setup) {
          coin.setup = setup;
          coin.err = null;
          const cs = b15.slice(0, -1);
          coin.confirmed = cs;
          coin.rsiSeries = setup.signal.rsiSeries || null;
        } else {
          coin.setup = null;
          coin.err = '봉 데이터가 부족해 계산할 수 없어요';
        }
      } catch (e) {
        coin.err = '시세를 받지 못했어요';
      } finally {
        done++;
        statusScan(done, SYMBOLS.length);
        updateCard(sym);
        if (S.selected === sym) { renderDetail(); renderChart(); }
        updateCounts();
      }
    });

    if (token !== S.scanToken) return;
    S.lastScanAt = Date.now();
    S.scannedOnce = true;
    renderList();
    statusLive();
    el.footTime.textContent = `${clock(S.lastScanAt)} 갱신`;

    if (!S.userTouched && !S.autoPicked) {
      const top = S.order.find(s => S.coins.get(s)?.setup) || S.order[0];
      if (top) { select(top, !isMobile()); S.autoPicked = true; }
    } else {
      renderDetail();
      renderChart();
    }
  } catch (e) {
    statusError('연결 실패 · 재시도');
    if (!S.scannedOnce) {
      el.list.innerHTML = '<div class="empty">실시간 시세에 연결하지 못했어요.<br>잠시 후 자동으로 다시 시도합니다.</div>';
    }
    setTimeout(() => { S.scanning = false; el.rescan.classList.remove('spin'); scanAll('retry'); }, 12000);
    return;
  } finally {
    if (token === S.scanToken) {
      S.scanning = false;
      el.rescan.classList.remove('spin');
    }
  }
  scheduleNext();
}

let nextTimer = null;
function scheduleNext() {
  clearTimeout(nextTimer);
  nextTimer = setTimeout(() => {
    if (document.hidden) { scheduleNext(); return; }
    scanAll('auto');
  }, 60000);
}

/* ---------- 이벤트 ---------- */
el.chips.addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  S.filter = btn.dataset.filter;
  el.chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === btn));
  renderList();
  const first = S.order[0];
  if (first) select(first, isMobile() ? false : S.detailOpen);
});

el.sort.addEventListener('change', () => {
  S.sort = el.sort.value;
  renderList();
});

let qTimer = null;
el.search.addEventListener('input', () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => {
    S.q = el.search.value.trim();
    renderList();
  }, 120);
});

el.tfSeg.addEventListener('click', e => {
  const btn = e.target.closest('.segbtn');
  if (!btn || btn.dataset.tf === S.tf) return;
  S.tf = btn.dataset.tf;
  el.tfSeg.querySelectorAll('.segbtn').forEach(b => {
    b.classList.toggle('on', b === btn);
    b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
  });
  renderChart();
});

el.rescan.addEventListener('click', () => {
  if (S.scanning) return;
  scanAll('manual');
});

el.detailClose.addEventListener('click', () => setSheet(false));
el.backdrop.addEventListener('click', () => setSheet(false));

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.detailOpen) setSheet(false);
});

el.chart.addEventListener('mousemove', e => {
  const r = el.chart.getBoundingClientRect();
  const hit = chart.hitTest(e.clientX - r.left);
  chart.setHover(hit ? { i: hit.i } : null);
});
el.chart.addEventListener('mouseleave', () => chart.setHover(null));

window.addEventListener('resize', () => {
  chart.resize();
  if (!isMobile() && S.selected && !S.detailOpen) setSheet(true);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - S.lastScanAt > 45000) scanAll('visible');
});

/* ---------- 시작 ---------- */
function boot() {
  for (const sym of SYMBOLS) { ensureCoin(sym); S.cards.set(sym, makeCard(sym)); }
  renderList();
  el.chartEmpty.classList.add('on');
  chart.resize();
  new ResizeObserver(() => chart.resize()).observe(el.chart.parentElement);
  scanAll('boot');
}

boot();
