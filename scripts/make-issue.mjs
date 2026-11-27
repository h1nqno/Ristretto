// 오늘 자 신문 한 부를 만든다: RSS 수집 → 데스크별 Claude 편집 → data/issues/YYYY-MM-DD.json
// Claude는 `claude -p`(Claude Code CLI)로 부른다 — 로컬은 로그인한 구독, CI는 CLAUDE_CODE_OAUTH_TOKEN.
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fetchMarkets } from './markets.mjs';

const WINDOW_HOURS = 24;
const PER_FEED = 30;      // 피드 하나에서 가져올 최대 건수 (최신순)
const PER_DESK = 120;     // Claude에 넘길 최대 건수
const ARTICLE_CHARS = 6000; // 원문 한 페이지에서 Claude에 넘길 최대 글자 수
const MODEL = process.env.RISTRETTO_MODEL || 'sonnet';

const root = new URL('..', import.meta.url);
const desks = JSON.parse(await readFile(new URL('data/desks.json', root), 'utf8'));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // KST

// 지난 호에 이미 실린 기사 주소. 수집 창이 24시간보다 긴 피드(hours)나 늦게 돈 날 겹친 글을 다시 싣지 않는다.
const issuesDir = new URL('data/issues/', root);
const prevFile = (await readdir(issuesDir).catch(() => [])).filter((f) => f < `${today}.json`).sort().at(-1);
const published = new Set(prevFile
  ? JSON.parse(await readFile(new URL(prevFile, issuesDir), 'utf8')).desks.flatMap((d) => d.stories?.flatMap((s) => s.sources.map((x) => x.url)) ?? [])
  : []);

// ---------- RSS / Atom ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#'
      ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1))
      : ENTITIES[e.toLowerCase()] ?? m);
const clean = (s = '') =>
  decode(decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]+>/g, ' '))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const tag = (xml, ...names) => {
  for (const n of names) {
    const m = xml.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, 'i'));
    if (m) return m[1];
  }
  return '';
};
const linkOf = (xml) => {
  const atom = xml.match(/<link\b[^>]*?href=['"]([^'"]+)['"][^>]*>/i);
  return clean(tag(xml, 'link')) || (atom ? decode(atom[1]) : '');
};

async function fetchFeed(feed, retry = 1) {
  const res = await fetch(feed.url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; Ristretto/1.0)' },
    signal: AbortSignal.timeout(20_000),
  }).catch((e) => (retry ? null : Promise.reject(e)));
  if (!res) return fetchFeed(feed, retry - 1);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  // 날짜만 있고 시각이 00:00인 피드(Claude·Anthropic)는 hours: 48로 창을 넓힌다
  const since = Date.now() - (feed.hours ?? WINDOW_HOURS) * 3600e3;
  return [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)]
    .map(([x]) => ({
      source: clean(tag(x, 'source')) || feed.name, // Google News는 <source>에 실제 언론사가 있다
      title: clean(tag(x, 'title')),
      url: linkOf(x),
      time: Date.parse(clean(tag(x, 'pubDate', 'published', 'updated', 'dc:date'))),
      excerpt: clean(tag(x, 'description', 'summary', 'content')).slice(0, 300),
    }))
    .filter((it) => it.title && it.url && it.time >= since) // 날짜 없는 글은 옛 글일 수 있어 뺀다
    .sort((a, b) => b.time - a.time)
    .slice(0, PER_FEED);
}

async function collect(desk) {
  const results = await Promise.allSettled(desk.feeds.map(fetchFeed));
  const failedFeeds = [];
  const seen = new Set();
  const items = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      failedFeeds.push(desk.feeds[i].name);
      console.warn(`  ⚠ ${desk.id} / ${new URL(desk.feeds[i].url).hostname}: ${r.reason.message}`);
      return;
    }
    for (const it of r.value) {
      const key = it.title.replace(/\s+-\s+[^-]+$/, '').replace(/\W/g, '').toLowerCase();
      if (seen.has(it.url) || seen.has(key) || published.has(it.url)) continue;
      seen.add(it.url).add(key);
      items.push(it);
    }
  });
  items.sort((a, b) => b.time - a.time);
  return { items: items.slice(0, PER_DESK), failedFeeds };
}

// ---------- 원문 본문 (fullText 데스크) ----------

// 원문 페이지에서 본문 텍스트만 뽑는다. 막히거나(403 등) 본문이 짧으면 빈 문자열.
async function articleText(url) {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; Ristretto/1.0)' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok || !/html/.test(res.headers.get('content-type') ?? '')) return { text: '' };
    const html = (await res.text()).slice(0, 2e6);
    const body = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
    const text = clean(tag(body, 'article', 'main', 'body') || body).slice(0, ARTICLE_CHARS);
    // GeekNews 글은 원문 요약이라 원문 링크도 따라간다
    const origin = html.match(/href='(https?:[^']+)' class='[^']*topic-title-link/)?.[1];
    return { text: text.length >= 300 ? text : '', origin };
  } catch {
    return { text: '' };
  }
}

// Google News 링크는 리다이렉트라 본문이 없다 → 그 밖의 출처에서 처음 읽히는 것 하나
async function storyText(s) {
  for (const { url } of s.sources.filter((x) => !x.url.includes('news.google.com')).slice(0, 2)) {
    const a = await articleText(url);
    if (!a.text) continue;
    const o = a.origin ? await articleText(a.origin) : null;
    return [a.text, o?.text].filter(Boolean).join('\n\n');
  }
  return '';
}

// ---------- Claude 편집 ----------

const SCHEMA = {
  type: 'object',
  required: ['overview', 'keywords', 'stories'],
  properties: {
    overview: { type: 'string' },
    keywords: {
      type: 'array',
      items: { type: 'object', required: ['term', 'desc'], properties: { term: { type: 'string' }, desc: { type: 'string' } } },
    },
    stories: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'summary', 'why', 'sourceIds'],
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          why: { type: 'string' },
          sourceIds: { type: 'array', items: { type: 'integer' } },
          impacts: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name', 'kind', 'effect', 'strength', 'horizon', 'reason'],
              properties: {
                name: { type: 'string' },
                kind: { enum: ['stock', 'sector'] },
                effect: { enum: ['good', 'bad', 'mixed'] },
                strength: { enum: ['high', 'mid', 'low'] },
                horizon: { enum: ['short', 'long'] },
                reason: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

const nowKST = () => {
  const d = new Date(Date.now() + 9 * 3600e3);
  return `${d.toISOString().slice(0, 10)} (${'일월화수목금토'[d.getUTCDay()]}) ${d.toISOString().slice(11, 16)} KST`;
};

const promptFor = (desk) => `<role>
너는 한 사람만 읽는 개인 조간신문 '${desk.name}' 데스크의 편집자이자 ${desk.role}
</role>

<context>
현재 시각: ${nowKST()}
입력은 지난 ${WINDOW_HOURS}시간 동안 코드가 RSS로 수집한 기사 목록이다. 각 줄은 [번호] (출처) 제목 — 발췌 형식이다.
너는 인터넷을 볼 수 없다. 이 목록이 사실의 전부다. 학습 데이터 속 기억은 이미 낡았으니 사실의 근거로 쓰지 않는다.
담당 범위: ${desk.scope}
</context>

<rules>
1. 근거: 목록에 없는 사실·숫자·날짜·인용을 만들지 않는다. 수치는 발췌에 적힌 그대로 쓰고, 계산해서 새 숫자를 만들지 않는다.
2. 사실과 해석 분리: summary에는 기사에 나온 사실만 쓴다. 너의 분석은 why에만 쓴다.
3. 검증 수준: '단독', '소식통', '~로 알려졌다', '검토 중'처럼 확정되지 않은 소식은 title과 summary에서 단정하지 않고 '~보도', '~검토'로 쓴다.
4. 묶기: 같은 사건을 다룬 기사만 한 story로 묶는다. 같은 회사라도 서로 다른 발표·제품은 따로 다룬다. 'OO 관련 소식'처럼 주제로 묶지 않는다.
5. 개수: 중요한 순서로 최대 12개. 다룰 만한 소식이 적은 날은 적게 낸다. 개수를 채우려고 한 사건을 쪼개거나 범위에서 벗어난 약한 기사를 넣지 않는다.
6. 매수·매도 권유나 전망 단정은 하지 않는다.
7. 담당 범위에 맞는 기사가 없으면 stories와 keywords를 빈 배열로 두고, overview에 그 사실을 쓴다.
</rules>

<task>
1. 담당 범위에 맞는 기사를 골라 stories를 만든다.
2. 각 story
   - title: 사실 위주의 한국어 한 줄
   - summary: 무슨 일이 있었는지 한국어 2~3문장. 사실만.
   - why: 왜 중요한가. 독자에게 무엇이 달라지는지 한국어 1~2문장. 기사 내용에서 끌어낸 분석만 쓰고, 덧붙일 것이 없으면 빈 문자열.
   - sourceIds: 근거로 쓴 기사 번호 전부
3. overview: 오늘 이 분야의 흐름을 한국어 2문장으로.
4. keywords: ${desk.keywordGuide}
${desk.impacts ? `5. impacts: 기사에 근거가 있을 때만, 그 story가 영향을 주는 종목이나 섹터를 판단한다. 한 story에 최대 3개. 근거가 없으면 빈 배열.
   - name: 종목명(한국에서 흔히 쓰는 한글 표기. 예: 삼성전자, 엔비디아, 메타) 또는 섹터명(예: 반도체, 방산). 코스피·나스닥 같은 시장 전체는 적지 않는다.
   - kind: stock 또는 sector
   - effect: good(호재), bad(악재), mixed(혼재). 같은 종목에 호재와 악재가 함께 있고 어느 쪽이 큰지 기사로 판단하기 어려우면 mixed.
   - strength: high는 실적 추정치나 기업가치를 바꿀 수준(수주·가이던스·규제 결정 등), mid는 실적에 일부 영향, low는 단기 심리에만 영향을 주는 수준.
   - horizon: short(며칠~수주) 또는 long(분기 이상)
   - reason: 왜 그렇게 판단했는지 기사에 나온 원인(실적·수요·가격·정책·계약 등)과 영향 경로(매출·이익률·수급·밸류에이션·규제)로 한 문장(40자 안팎).
     예: "AI 서버 투자로 메모리 값이 올라 매출이 늘어남"
   판단 기준: 앞으로 주가에 영향을 줄 새 정보로 판단한다. 이미 일어난 주가 급등·급락은 판단에서 빼고,
   기사가 새로 전하는 전망(목표가 상향·하향, 수주, 가이던스, 신사업)을 지난 실적보다 우선한다.
   주가가 올랐다·내렸다, 매수·매도가 몰렸다는 결과는 reason이 될 수 없다. 원인이 기사에 없으면 그 표시는 적지 않는다.
   근거가 약하면 mixed로 두거나 strength를 low로 두고, 확신을 부풀리지 않는다.
` : ''}</task>

<final_check>
출력 전에 모든 story를 다시 확인하고, 어긋나면 고치거나 뺀다.
- sourceIds의 기사가 실제로 그 story의 근거인가
- summary의 숫자와 고유명사가 해당 기사 제목·발췌에 있는가
- 서로 다른 사건이 한 story에 묶이지 않았는가
- summary에 분석이, why에 기사에 없는 사실이 섞이지 않았는가
</final_check>`;

function runClaude(prompt, input, schema = SCHEMA) {
  return new Promise((resolve, reject) => {
    // cwd를 임시 폴더로: 이 저장소의 CLAUDE.md 같은 개발용 지침이 편집에 섞이지 않게
    const p = spawn('claude', ['-p', prompt, '--model', MODEL, '--tools', '', '--output-format', 'json', '--json-schema', JSON.stringify(schema)], {
      cwd: tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => p.kill(), 10 * 60e3); // 편집 한 번에 2~4분, 느린 날을 위해 여유
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      try {
        const r = JSON.parse(out);
        if (r.is_error || !r.structured_output) throw new Error(r.result || r.subtype);
        resolve(r.structured_output);
      } catch (e) {
        reject(new Error(`claude exited with code ${code}: ${(e.message || err).slice(0, 300)}`));
      }
    });
    p.stdin.end(input);
  });
}

// 이유가 원인이 아니라 주가 움직임 자체인 표현. 지시문으로 막아도 새어 나와서 코드로 한 번 더 거른다.
// "유가 급등", "달러 강세"처럼 원인으로 쓰이는 말은 걸리지 않게 주가·수급·추세 표현만 좁게 잡는다.
const PRICE_MOVE = /(?<!목표)주가|상한가|하한가|순매수|순매도|매수세|매도세|(상승|하락)세를\s*(유지|이어|기록|보)|(강세|약세)를\s*(유지|이어|기록)/;

// 호재·악재(혼재 포함) 표시는 형식이 맞는 것만, 이유가 주가 움직임인 것은 빼고, 종목·섹터당 하나씩, 최대 3개
function cleanImpacts(list = []) {
  const seen = new Set();
  return list
    .filter((x) => x.name?.trim() && ['stock', 'sector'].includes(x.kind) && ['good', 'bad', 'mixed'].includes(x.effect))
    .filter((x) => {
      if (!PRICE_MOVE.test(x.reason ?? '')) return true;
      console.warn(`  ⚠ dropped impact "${x.name}": reason is a price move (${x.reason})`);
      return false;
    })
    .filter((x) => !seen.has(x.name.trim()) && seen.add(x.name.trim()))
    .slice(0, 3)
    .map(({ name, kind, effect, strength, horizon, reason }) => ({
      name: name.trim(),
      kind,
      effect,
      ...(['high', 'mid', 'low'].includes(strength) && { strength }),
      ...(['short', 'long'].includes(horizon) && { horizon }),
      reason: reason?.trim().slice(0, 120) || '',
    }));
}

const POINTS_SCHEMA = {
  type: 'object',
  required: ['stories'],
  properties: {
    stories: {
      type: 'array',
      items: { type: 'object', required: ['id', 'points'], properties: { id: { type: 'integer' }, points: { type: 'array', items: { type: 'string' } } } },
    },
  },
};

const pointsPrompt = (desk) => `너는 한 사람만 읽는 개인 조간신문의 '${desk.name}' 데스크 편집자다.
입력은 오늘 고른 기사들의 원문 페이지 텍스트다. 각 기사는 [번호] 제목 줄로 시작하고 그 아래가 본문이다.

각 기사의 points(핵심 정리)를 한국어로 만든다.
- 여러 항목을 나열하는 글(예: "15가지 패턴", "10가지 팁")이면 본문에 나온 항목을 빠짐없이 순서대로 하나씩 적는다.
  본문에 일부만 있으면 있는 것만 적는다. 개수를 맞추려고 지어내지 않는다.
- 그 밖의 글은 독자가 직접 써 보거나 판단하는 데 필요한 요점 3~5개.
- 항목 하나는 한 문장. 이름이 있는 항목이면 "이름: 설명" 형식으로.
- 본문에 없는 사실·숫자를 만들지 않는다. 메뉴·댓글·추천 글·광고처럼 본문이 아닌 부분은 무시한다.
- 본문이 제목과 무관하거나 읽을 내용이 없으면 points를 빈 배열로 둔다.`;

// 고른 기사의 원문을 읽어 points를 붙인다. 실패해도 요약만 있는 기사로 발행한다.
async function addPoints(desk, stories) {
  const texts = await Promise.all(stories.map(storyText));
  const ids = stories.map((_, i) => i).filter((i) => texts[i]);
  console.log(`  ${desk.id}: full text for ${ids.length}/${stories.length} stories`);
  if (!ids.length) return;
  const input = ids.map((i) => `[${i + 1}] ${stories[i].title}\n${texts[i]}`).join('\n\n');
  try {
    const out = await runClaude(pointsPrompt(desk), input, POINTS_SCHEMA);
    for (const { id, points } of out.stories) {
      const list = points.map((p) => p.trim()).filter(Boolean).slice(0, 20);
      if (texts[id - 1] && list.length) stories[id - 1].points = list;
    }
  } catch (e) {
    console.warn(`  ⚠ ${desk.id} points: ${e.message}`);
  }
}

async function edit(desk) {
  const { items, failedFeeds } = await collect(desk);
  const base = { id: desk.id, name: desk.name, itemCount: items.length, failedFeeds };
  if (!items.length) return { ...base, error: '지난 24시간 동안 수집된 기사가 없습니다.' };

  const input = items.map((it, i) => `[${i + 1}] (${it.source}) ${it.title} — ${it.excerpt}`).join('\n');
  try {
    const out = await runClaude(promptFor(desk), input);
    // 근거 번호가 실제 목록에 있는 것만 남긴다. 근거가 하나도 없는 story는 버린다.
    const stories = out.stories
      .map((s) => ({
        title: s.title,
        summary: s.summary,
        ...(s.why?.trim() && { why: s.why.trim() }),
        sources: [...new Set(s.sourceIds)]
          .filter((n) => items[n - 1])
          .map((n) => ({ title: items[n - 1].title, url: items[n - 1].url, source: items[n - 1].source })),
        ...(desk.impacts && { impacts: cleanImpacts(s.impacts) }),
      }))
      .filter((s) => s.sources.length);
    const dropped = out.stories.length - stories.length;
    if (dropped) console.warn(`  ⚠ ${desk.id}: dropped ${dropped} stories with no valid source`);
    if (desk.fullText) await addPoints(desk, stories);
    return { ...base, overview: out.overview, keywords: out.keywords, stories };
  } catch (e) {
    console.warn(`  ⚠ ${desk.id}: ${e.message}`);
    return { ...base, error: `편집 실패: ${e.message}` };
  }
}

// ---------- 발행 ----------

console.log(`Editing issue ${today} (model: ${MODEL})`);
const [result, markets] = await Promise.all([Promise.all(desks.map(edit)), fetchMarkets()]);
for (const d of result) console.log(`  ${d.id}: ${d.itemCount} collected → ${d.error ? 'failed' : `${d.stories.length} stories`}`);
console.log(`  markets: ${markets.filter((m) => !m.error).length}/${markets.length} indices`);

// 전부 실패면 발행하지 않고 실패로 끝낸다 — 빈 신문이 "오늘은 소식 없음"으로 보이지 않게
if (result.every((d) => d.error)) {
  console.error('All desks failed. Not publishing.');
  process.exit(1);
}

await mkdir(new URL('data/issues/', root), { recursive: true });
const file = new URL(`data/issues/${today}.json`, root);
await writeFile(file, JSON.stringify({ date: today, generatedAt: new Date().toISOString(), markets, desks: result }, null, 2) + '\n');
console.log(`Published → data/issues/${today}.json`);
