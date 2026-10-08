// 주요 지수. 숫자는 Claude가 아니라 시세 데이터에서 직접 가져온다.
// Yahoo Finance 차트 API(비공식) — 막히면 그 지수만 error로 남기고 발행은 계속한다.
const INDICES = [
  { id: 'kospi', name: 'KOSPI', symbol: '^KS11' },
  { id: 'kosdaq', name: 'KOSDAQ', symbol: '^KQ11' },
  { id: 'nasdaq', name: 'NASDAQ', symbol: '^IXIC' },
  { id: 'sp500', name: 'S&P 500', symbol: '^GSPC' },
  { id: 'dow', name: 'DOW', symbol: '^DJI' },
];

const round = (x) => Math.round(x * 100) / 100;

// 연결이 한 번 끊겨도 바로 포기하지 않고 한 번 더 시도한다 (기사 수집과 같은 방식)
async function quote({ symbol, ...ix }, retry = 1) {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`, {
    headers: { 'user-agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => (retry ? null : Promise.reject(e)));
  if (!res) return quote({ symbol, ...ix }, retry - 1);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json()).chart?.result?.[0];
  const m = r?.meta;
  // 일봉의 마지막 종가가 비어(null) 오는 날이 있다(2026-10-09 KOSPI). 그때 null을 건너뛰면 하루 전 값을 오늘 값으로 착각한다.
  // 그래서 현재가는 meta.regularMarketPrice, 비교 기준은 '현재가 날짜보다 앞선 날'의 마지막 종가로 잡는다.
  const day = (t) => new Date((t + (m?.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
  const closes = r?.indicators?.quote?.[0]?.close ?? [];
  const before = (r?.timestamp ?? [])
    .map((t, i) => ({ d: day(t), c: closes[i] }))
    .filter((x) => x.c != null && m && x.d < day(m.regularMarketTime));
  const price = m?.regularMarketPrice;
  if (price == null || !before.length) throw new Error('not enough data');
  const prev = before.at(-1).c;
  return {
    ...ix,
    price: round(price),
    change: round(price - prev),
    changePct: round((price / prev - 1) * 100),
    time: new Date(m.regularMarketTime * 1000).toISOString(),
  };
}

export async function fetchMarkets() {
  const results = await Promise.allSettled(INDICES.map((ix) => quote(ix)));
  return results.map((r, i) => {
    if (r.status === 'fulfilled') return r.value;
    console.warn(`  ⚠ market ${INDICES[i].id}: ${r.reason.message}`);
    const { symbol, ...ix } = INDICES[i];
    return { ...ix, error: true };
  });
}
