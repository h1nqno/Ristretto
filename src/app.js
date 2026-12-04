// 빌드 때 박힌 window.ISSUES(최신순)를 그린다. 서버에 묻는 것은 없다.
// 읽음 표시·테마·마지막 데스크는 이 기기의 localStorage에만 남는다.
const issues = window.ISSUES || [];
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const desktop = matchMedia('(min-width: 1024px)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};

const svg = (d) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  left: '<path d="M10 3 5 8l5 5"/>',
  right: '<path d="m6 3 5 5-5 5"/>',
  home: '<path d="M2.5 7 8 2.5 13.5 7v6.5h-4v-4h-3v4h-4Z"/>',
  external: '<path d="M6 3h7v7M13 3 4 12"/>',
  sun: '<circle cx="8" cy="8" r="3"/><path d="M8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
  moon: '<path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5Z"/>',
};

let issue = null;
let deskId = null;
const selected = {}; // 데스크별로 지금 열어 둔 기사 번호

const deskOf = (id) => issue.desks.find((d) => d.id === id);
const deskStyle = (id) => `--desk: var(--${id}, var(--ink))`; // 새 데스크를 추가해도 색만 없을 뿐 깨지지 않게
const readKey = (d, i) => `read:${issue.date}:${d}:${i}`;
const isRead = (d, i) => store.get(readKey(d, i)) === '1';

function fmt(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const w = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { m, d, w, short: `${m}월 ${d}일 (${w})` };
}

function sourceLine(sources) {
  const names = [...new Set(sources.map((s) => s.source))];
  return names.length > 1 ? `${names[0]} 외 ${names.length - 1}곳` : names[0];
}

// ---------- 그리기 ----------

// 호재는 빨강, 악재는 파랑(지수 상승·하락과 같은 색). 종목은 이름만, 섹터는 '○○ 섹터'
const EFFECT = { good: '호재', bad: '악재', mixed: '혼재' };
const impactLabel = (x) => `${x.name}${x.kind === 'sector' ? ' 섹터' : ''} ${EFFECT[x.effect]}`;
// 강도·시간축은 펼친 설명에만 (예전 호에는 없다)
const impactDetail = (x) => [x.strength && `강도 ${{ high: '상', mid: '중', low: '하' }[x.strength]}`, x.horizon && { short: '단기', long: '중장기' }[x.horizon]].filter(Boolean).join(' · ');
const impactsHTML = (list = []) => list.length
  ? `<span class="impacts">${list.map((x) => `<span class="impact ${x.effect}">${esc(impactLabel(x))}</span>`).join('')}</span>`
  : '';
// 리더에서는 이유가 있는 표시를 누르면 한 줄 설명이 펼쳐진다
const impactButtonsHTML = (list) => `<div class="impacts">${list.map((x, n) => x.reason
  ? `<button type="button" class="impact ${x.effect}" data-impact="${n}" aria-expanded="false">${esc(impactLabel(x))}${svg('<path d="m4.5 6.5 3.5 3.5 3.5-3.5"/>')}</button>`
  : `<span class="impact ${x.effect}">${esc(impactLabel(x))}</span>`).join('')}</div>`;

const PANEL = '<div class="chip-panel" aria-hidden="true"><div class="chip-panel-inner"><p class="chip-desc"></p></div></div>';

function deskHTML(d) {
  const failed = d.failedFeeds?.length ? `<p class="desk-foot">이번 호에 못 가져온 출처: ${esc(d.failedFeeds.join(', '))}</p>` : '';
  const head = `<header class="desk-head"><h2><span class="head-cup" data-cup="${d.id}">${CUP}</span>${esc(d.name)}</h2>${d.error ? '' : `<p class="desk-meta">수집한 ${d.itemCount}건에서 ${d.stories.length}건을 골랐습니다</p>`}</header>`;
  if (d.error) {
    return `<section class="desk" data-desk="${d.id}" style="${deskStyle(d.id)}">${head}<p class="notice">${esc(d.error)}</p>${failed}</section>`;
  }
  const chips = d.keywords.length
    ? `<div class="chips">${d.keywords.map((k, i) => `<button type="button" class="chip" data-chip="${i}" aria-expanded="false">${esc(k.term)}</button>`).join('')}</div>${PANEL}`
    : '';
  const rows = d.stories.map((s, i) => `
    <li><button type="button" class="story" data-story="${i}">
      <span class="story-dot" aria-hidden="true"></span>
      <span class="story-title">${esc(s.title)}</span>
      ${impactsHTML(s.impacts)}
      <span class="story-meta">${esc(sourceLine(s.sources))}</span>
    </button></li>`).join('');
  return `<section class="desk" data-desk="${d.id}" style="${deskStyle(d.id)}" aria-label="${esc(d.name)}">
    ${head}<p class="overview">${esc(d.overview)}</p>${chips}
    <div class="stories-wrap"><span class="pill" aria-hidden="true"></span><ol class="stories">${rows}</ol></div>${failed}</section>`;
}

function readerHTML(d, i) {
  const s = d.stories[i];
  const links = s.sources.map((x) => `
    <li><a href="${esc(x.url)}" target="_blank" rel="noopener">
      <span class="src-name">${esc(x.source)}</span><span class="src-title">${esc(x.title)}</span>${svg(ICON.external)}
    </a></li>`).join('');
  return `<div class="reader-inner" style="${deskStyle(d.id)}">
    <p class="reader-meta"><span class="reader-desk">${esc(d.name)}</span><span>${i + 1} / ${d.stories.length}</span></p>
    <h2 class="reader-title">${esc(s.title)}</h2>
    ${s.impacts?.length ? `<div class="reader-impacts">${impactButtonsHTML(s.impacts)}${PANEL}<p class="impact-note">기사 내용을 바탕으로 AI가 분류했습니다.</p></div>` : ''}
    <p class="reader-summary">${esc(s.summary)}</p>
    ${s.why ? `<p class="reader-why"><strong>왜 중요한가</strong>${esc(s.why)}</p>` : ''}
    ${s.points?.length ? `<h3 class="reader-points-head">핵심 정리</h3><ol class="reader-points">${s.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
    <h3 class="reader-sources-head">출처 ${s.sources.length}건</h3>
    <ul class="sources">${links}</ul>
    <nav class="reader-nav" aria-label="기사 이동">
      <button type="button" class="btn" data-step="-1" ${i === 0 ? 'disabled' : ''}>${svg(ICON.left)}이전 기사</button>
      <button type="button" class="btn" data-step="1" ${i === d.stories.length - 1 ? 'disabled' : ''}>다음 기사${svg(ICON.right)}</button>
    </nav>
  </div>`;
}

const emptyReaderHTML = () => `<div class="reader-empty">
  <p class="reader-empty-title">읽을 기사를 고르세요</p>
  <p>목록에서 기사를 누르거나 <kbd>J</kbd> <kbd>K</kbd>로 넘기세요. 단축키 전체는 <kbd>?</kbd></p>
</div>`;

// ---------- 홈: 지수 + 데스크별 브리핑 ----------

const num = (x) => x.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function marketsHTML(markets) {
  if (!markets) return '<p class="markets-note">지수는 다음 호부터 표시됩니다.</p>';
  const dirOf = (m) => (m.change > 0 ? 'up' : m.change < 0 ? 'down' : 'flat');
  const arrow = { up: '▲', down: '▼', flat: '' };
  const pct = (m) => `${m.changePct > 0 ? '+' : ''}${m.changePct.toFixed(2)}%`;
  const tiles = markets.map((m) => {
    if (m.error) return `<div class="tile"><p class="tile-name">${esc(m.name)}</p><p class="tile-price is-missing">불러오지 못함</p></div>`;
    const dir = dirOf(m);
    return `<div class="tile ${dir}">
      <p class="tile-name">${esc(m.name)}</p>
      <p class="tile-price">${num(m.price)}</p>
      <p class="tile-change">${arrow[dir]} ${num(Math.abs(m.change))}<span>${pct(m)}</span></p>
    </div>`;
  }).join('');
  // 모바일: 한 줄로 흘러가는 전광판. 같은 묶음을 두 번 이어 붙여 끊김 없이 돈다.
  const tickerItems = markets.map((m) => (m.error
    ? `<span class="ticker-item"><span class="ticker-name">${esc(m.name)}</span><span class="ticker-change">불러오지 못함</span></span>`
    : `<span class="ticker-item ${dirOf(m)}"><span class="ticker-name">${esc(m.name)}</span><span class="ticker-price">${num(m.price)}</span><span class="ticker-change">${arrow[dirOf(m)]} ${pct(m)}</span></span>`)).join('');
  const ticker = `<div class="ticker"><div class="ticker-track">
    <div class="ticker-group">${tickerItems}</div><div class="ticker-group" aria-hidden="true">${tickerItems}</div>
  </div></div>`;
  const day = (id, timeZone) => {
    const m = markets.find((x) => x.id === id && !x.error);
    return m && new Date(m.time).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', timeZone });
  };
  const kr = day('kospi', 'Asia/Seoul');
  const us = day('sp500', 'America/New_York');
  const note = [kr && `한국 ${kr}`, us && `미국 ${us}`].filter(Boolean).join(', ');
  return `<div class="tiles">${tiles}</div>${ticker}${note ? `<p class="markets-note">${note} 거래 기준</p>` : ''}`;
}

function homeHTML() {
  const briefs = issue.desks.map((d) => `
    <article class="brief" style="${deskStyle(d.id)}">
      <header class="brief-head"><h3><span class="head-cup" data-cup="${d.id}">${CUP}</span>${esc(d.name)}</h3><span class="brief-unread" data-unread="${d.id}"></span></header>
      ${d.error ? `<p class="notice">${esc(d.error)}</p>` : `
        <p class="brief-overview">${esc(d.overview)}</p>
        <ul class="brief-top">${d.stories.slice(0, 3).map((s, i) => `
          <li><button type="button" class="brief-story" data-goto="${d.id}:${i}">${esc(s.title)}</button></li>`).join('')}
        </ul>`}
      <button type="button" class="brief-more" data-open-desk="${d.id}">${d.error ? '데스크 보기' : `${d.stories.length}건 모두 보기`}${svg(ICON.right)}</button>
    </article>`).join('');
  return `<div class="home-inner">
    <h2 class="home-title">오늘의 브리핑</h2>
    <section class="markets" aria-label="주요 지수">${marketsHTML(issue.markets)}</section>
    <div class="briefs">${briefs}</div>
  </div>`;
}

const archiveHTML = () => `<ul class="archive-list">${issues.map((i, n) => `
  <li><button type="button" class="archive-item" data-date="${i.date}" aria-current="${i.date === issue.date}">
    ${fmt(i.date).short}${n === 0 ? '<span class="badge">최신</span>' : ''}
  </button></li>`).join('')}</ul>`;

function renderIssue(date) {
  issue = issues.find((i) => i.date === date) || issues[0];
  const idx = issues.indexOf(issue);
  const f = fmt(issue.date);
  const time = new Date(issue.generatedAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });
  $('#date-main').textContent = `${f.m}월 ${f.d}일`;
  $('#date-sub').textContent = `${f.w}요일, ${time} 편집`;
  $('#date-button-label').textContent = f.short;
  document.title = `ristretto ${f.short}`;
  $('#prev-issue').disabled = idx >= issues.length - 1;
  $('#next-issue').disabled = idx <= 0;
  $('#archive').innerHTML = archiveHTML();

  $('#desk-nav').innerHTML = `<span class="pill" aria-hidden="true"></span>
    <button type="button" class="desk-link" data-desk-tab="home">
      ${svg(ICON.home)}<span>홈</span><span></span><kbd>0</kbd>
    </button>` + issue.desks.map((d, i) => `
    <button type="button" class="desk-link" data-desk-tab="${d.id}" style="${deskStyle(d.id)}">
      ${CUP}
      <span>${esc(d.name)}</span><span class="count"></span><kbd>${i + 1}</kbd>
    </button>`).join('');
  $('#seg').innerHTML = `<button type="button" class="seg-btn" data-desk-tab="home">${svg(ICON.home)}<span>홈</span></button>`
    + issue.desks.map((d) => `
    <button type="button" class="seg-btn" data-desk-tab="${d.id}" style="${deskStyle(d.id)}">
      <span class="seg-icon">${CUP}<span class="count"></span></span>
      <span>${esc(d.name)}</span>
    </button>`).join('');
  $('#desks').innerHTML = `<section class="desk home" data-desk="home" aria-label="홈">${homeHTML()}</section>`
    + issue.desks.map(deskHTML).join('');

  for (const k of Object.keys(selected)) delete selected[k];
  deskId = null;
  $$('.pill').forEach((p) => (p.style.opacity = '0'));
  const saved = store.get('desk');
  selectDesk(saved === 'home' || issue.desks.some((d) => d.id === saved) ? saved : 'home', { instant: true });
}

// 리스트레토 한 잔: 막 내린 잔에서 시작해 읽은 만큼 마셔서 줄어든다. 남아 있는 동안만 김이 오른다.
const CUP = `<svg class="cup" viewBox="0 0 24 24" aria-hidden="true">
  <path class="cup-steam" d="M9 2.8c-1 1.2 1 2 0 3.4M12 2.8c-1 1.2 1 2 0 3.4"/>
  <path class="cup-coffee" d=""/>
  <path class="cup-line" d="M6 9.5H15V13A4.5 4.5 0 0 1 10.5 17.5A4.5 4.5 0 0 1 6 13ZM15 10.6h1.1a2 2 0 0 1 0 4H15M4.5 20.2H16.5"/>
</svg>`;

// 잔 안쪽(곧은 벽 + 둥근 바닥)에 맞춘 커피 모양. level 0 = 빈 잔, 1 = 가득
function coffeePath(level) {
  if (level <= 0) return '';
  const y = 17.5 - 8 * level;
  if (y <= 13) return `M6 ${y}H15V13A4.5 4.5 0 0 1 6 13Z`;
  const w = Math.sqrt(Math.max(0, 20.25 - (y - 13) ** 2));
  return `M${10.5 - w} ${y}H${10.5 + w}A4.5 4.5 0 0 1 ${10.5 - w} ${y}Z`;
}

// 수위가 바뀌면 이전 높이에서 부드럽게 내려간다(path는 CSS로 전환되지 않아 직접 그린다)
function setCup(cup, level) {
  const from = cup.dataset.level === undefined ? level : +cup.dataset.level;
  cup.dataset.level = level;
  $('.cup-steam', cup).style.opacity = level > 0 ? 0.35 + 0.5 * level : 0;
  const coffee = $('.cup-coffee', cup);
  cancelAnimationFrame(cup.raf);
  if (from === level || reduceMotion.matches) { coffee.setAttribute('d', coffeePath(level)); return; }
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / 600);
    coffee.setAttribute('d', coffeePath(from + (level - from) * (1 - (1 - p) ** 3)));
    if (p < 1) cup.raf = requestAnimationFrame(tick);
  };
  cup.raf = requestAnimationFrame(tick);
}

// 읽은 기사는 흐려지고, 데스크마다 남은 개수가 줄고 잔이 비워진다
function updateProgress() {
  for (const d of issue.desks) {
    const total = d.stories?.length ?? 0;
    let read = 0;
    $$(`.desk[data-desk="${d.id}"] .story`).forEach((el) => {
      const i = +el.dataset.story;
      const r = isRead(d.id, i);
      read += r;
      el.classList.toggle('is-read', r);
      el.classList.toggle('is-selected', d.id === deskId && selected[d.id] === i);
    });
    $$(`[data-goto^="${d.id}:"]`).forEach((el) => el.classList.toggle('is-read', isRead(d.id, +el.dataset.goto.split(':')[1])));
    $$(`[data-unread="${d.id}"]`).forEach((el) => {
      el.textContent = d.error ? '' : read === total ? '다 읽음' : `${total - read}건 안 읽음`;
    });
    $$(`[data-desk-tab="${d.id}"]`).forEach((b) => {
      $('.count', b).textContent = d.error || read === total ? '' : total - read;
      const cup = $('.cup', b);
      if (cup) setCup(cup, total ? (total - read) / total : 0);
    });
    $$(`[data-cup="${d.id}"] .cup`).forEach((cup) => setCup(cup, total ? (total - read) / total : 0));
  }
}

// ---------- 선택 상자: 고른 항목 뒤로 미끄러져 간다 ----------

function placePill(pill, target, instant) {
  if (!pill) return;
  if (!target || !target.offsetHeight) { pill.style.opacity = '0'; return; }
  const jump = instant || pill.style.opacity !== '1' || reduceMotion.matches; // 처음 나타날 땐 미끄러지지 않고 그 자리에
  if (jump) pill.style.transition = 'none';
  pill.style.transform = `translateY(${target.offsetTop}px)`;
  pill.style.height = `${target.offsetHeight}px`;
  pill.style.opacity = '1';
  if (jump) { pill.offsetHeight; pill.style.transition = ''; }
}

const placeNavPill = (instant) => placePill($('#desk-nav .pill'), $(`.desk-link[data-desk-tab="${deskId}"]`), instant);
function placeStoryPill(id, instant) {
  const sec = $(`.desk[data-desk="${id}"]`);
  if (!sec) return;
  const i = selected[id];
  placePill($('.pill', sec), i === undefined ? null : $(`.story[data-story="${i}"]`, sec), instant);
}
const placeAllPills = () => {
  if (!issue) return;
  placeNavPill(true);
  issue.desks.forEach((d) => placeStoryPill(d.id, true));
};

// ---------- 동작 ----------

function selectDesk(id, { instant = false } = {}) {
  if (id !== 'home' && !deskOf(id)) return;
  const changed = id !== deskId;
  deskId = id;
  store.set('desk', id);
  $$('[data-desk-tab]').forEach((b) => b.setAttribute('aria-current', String(b.dataset.deskTab === id)));
  $$('.desk').forEach((s) => s.classList.toggle('is-active', s.dataset.desk === id));
  $('.app').classList.toggle('is-home', id === 'home');
  placeNavPill(instant);

  if (desktop.matches) {
    if (changed) $('#desks').scrollTop = 0;
    if (id !== 'home') {
      selected[id] === undefined ? ($('#reader').innerHTML = emptyReaderHTML()) : openStory(selected[id], { instant: changed });
    }
  } else {
    const box = $('#desks');
    const page = $$('.desk', box).findIndex((s) => s.dataset.desk === id);
    const left = page * box.clientWidth;
    if (Math.abs(box.scrollLeft - left) > 1) {
      box.scrollTo({ left, behavior: instant || reduceMotion.matches ? 'instant' : 'smooth' });
    }
  }
  updateProgress();
}

function openStory(i, { instant = false } = {}) {
  const d = deskOf(deskId);
  if (!d?.stories?.[i]) return;
  selected[deskId] = i;
  store.set(readKey(deskId, i), '1');
  updateProgress();
  placeStoryPill(deskId, instant);
  if (desktop.matches) {
    const reader = $('#reader');
    reader.innerHTML = readerHTML(d, i);
    reader.scrollTop = 0;
    $(`.desk.is-active .story[data-story="${i}"]`)?.scrollIntoView({ block: 'nearest' });
  } else {
    openSheet(readerHTML(d, i), 'story');
  }
}

function go(date) {
  if (!date) return;
  history.replaceState(null, '', `#${date}`);
  closeSheet();
  renderIssue(date);
}

// 키워드 칩과 호재·악재 표시가 같이 쓰는 펼침 상자. group 안의 버튼 하나만 열린다.
function togglePanel(btn, group, html, tone) {
  const panel = $('.chip-panel', group);
  const desc = $('.chip-desc', panel);
  const wasOpen = btn.getAttribute('aria-expanded') === 'true';
  const switching = !wasOpen && panel.classList.contains('is-open');
  const from = panel.getBoundingClientRect().height; // 지금 화면에 보이는 높이(애니메이션 중이면 그 중간값)에서 출발
  $$('[aria-expanded]', group).forEach((c) => c.setAttribute('aria-expanded', 'false'));
  // 펼치고 접는 건 CSS가 높이를 애니메이션한다. 닫을 땐 글을 지우지 않아야 접히는 동안 내용이 보인다.
  panel.classList.toggle('is-open', !wasOpen);
  panel.setAttribute('aria-hidden', String(wasOpen));
  if (wasOpen) return;
  btn.setAttribute('aria-expanded', 'true');
  desc.innerHTML = html;
  if (tone) panel.dataset.tone = tone;
  if (!switching || reduceMotion.matches) return;
  panel.morph?.cancel();
  const to = panel.getBoundingClientRect().height;
  panel.morph = panel.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  desc.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' });
}

function toggleChip(btn) {
  const sec = btn.closest('.desk');
  const k = deskOf(sec.dataset.desk).keywords[+btn.dataset.chip];
  togglePanel(btn, sec, `<strong>${esc(k.term)}</strong>${esc(k.desc)}`);
}

function toggleImpact(btn) {
  const x = deskOf(deskId).stories[selected[deskId]].impacts[+btn.dataset.impact];
  const detail = impactDetail(x);
  togglePanel(btn, btn.closest('.reader-impacts'), `<strong>${esc(impactLabel(x))}${detail ? ` · ${detail}` : ''}</strong>${esc(x.reason)}`, x.effect);
}

// ---------- 모바일: 데스크 스와이프 + 세그먼트 ----------

let settleTimer;
$('#desks').addEventListener('scroll', (e) => {
  if (desktop.matches) return;
  const box = e.currentTarget;
  const p = box.scrollLeft / box.clientWidth;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => {
    const id = $$('.desk', box)[Math.round(p)]?.dataset.desk;
    if (id && id !== deskId) selectDesk(id);
  }, 90);
}, { passive: true });

// ---------- 모바일: 바텀 시트 ----------

const sheet = $('#sheet');
const scrim = $('#scrim');
let lastFocus = null;

function openSheet(html, kind) {
  $('#sheet-body').innerHTML = html;
  $('#sheet-body').scrollTop = 0;
  sheet.dataset.kind = kind;
  sheet.setAttribute('aria-label', kind === 'dates' ? '날짜 선택' : '기사');
  if (sheet.classList.contains('is-open')) return;
  lastFocus = document.activeElement;
  sheet.inert = false;
  sheet.style.transform = '';
  sheet.classList.add('is-open');
  scrim.classList.add('is-open');
  sheet.focus({ preventScroll: true });
}

function closeSheet() {
  if (!sheet.classList.contains('is-open')) return;
  sheet.style.transform = ''; // 끌던 위치에서 그대로 내려가게 transition에 맡긴다
  sheet.classList.remove('is-open');
  scrim.classList.remove('is-open');
  sheet.inert = true;
  lastFocus?.focus?.({ preventScroll: true });
}

// 손잡이를 끌면 1:1로 따라오고, 놓을 때의 속도로 닫힐지 돌아갈지 정한다
let drag = null;
const handle = $('#sheet-handle');
handle.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  handle.setPointerCapture(e.pointerId);
  drag = { y0: e.clientY, y: e.clientY, t: e.timeStamp, v: 0, dy: 0 };
  sheet.classList.add('is-dragging');
});
handle.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const raw = e.clientY - drag.y0;
  drag.dy = raw < 0 ? -Math.sqrt(-raw) * 2 : raw; // 위로는 고무줄처럼 버틴다
  drag.v = (e.clientY - drag.y) / Math.max(1, e.timeStamp - drag.t); // px/ms
  drag.y = e.clientY;
  drag.t = e.timeStamp;
  sheet.style.transform = `translateY(${drag.dy}px)`;
});
const endDrag = () => {
  if (!drag) return;
  sheet.classList.remove('is-dragging');
  const projected = drag.dy + drag.v * 499; // 감속률 0.998로 멈출 위치를 내다본다
  drag = null;
  if (projected > sheet.offsetHeight * 0.4) closeSheet();
  else sheet.style.transform = '';
};
handle.addEventListener('pointerup', endDrag);
handle.addEventListener('pointercancel', endDrag);

// 시트 본문: 좌우로 밀면 이전·다음 기사, 맨 위에서 아래로 끌면 시트가 내려간다.
// 세로 스크롤은 브라우저에 맡기고, 방향이 정해진 뒤에만 가로채기 위해 touch 이벤트를 쓴다.
const sheetBody = $('#sheet-body');
const rubber = (x, dim) => (x * dim * 0.55) / (dim + 0.55 * Math.abs(x)); // 끝에서는 고무줄처럼 버틴다
const canStep = (step) => {
  const d = deskOf(deskId);
  const i = selected[deskId] + step;
  return !!d?.stories && i >= 0 && i < d.stories.length;
};

// 이전·다음 기사를 지금 기사 양옆(지금 보이는 높이)에 미리 붙여 둔다. 밀면 같이 딸려 들어와 빈 화면이 안 생긴다
function peek(inner) {
  if ($('.reader-inner', inner)) return;
  for (const step of [-1, 1]) {
    if (!canStep(step)) continue;
    inner.insertAdjacentHTML('beforeend', readerHTML(deskOf(deskId), selected[deskId] + step));
    const n = inner.lastElementChild;
    n.inert = true;
    Object.assign(n.style, { position: 'absolute', top: `${sheetBody.scrollTop}px`, left: `${step * sheetBody.clientWidth}px`, width: '100%' });
  }
}
const unpeek = (inner) => $$('.reader-inner', inner).forEach((n) => n.remove());

let sliding = false; // 넘어가는 중에 또 밀면 두 칸 넘어가지 않게
function slideStory(step, fromX = 0) {
  if (sliding || !canStep(step)) return;
  const w = sheetBody.clientWidth;
  const ease = 'cubic-bezier(0.32, 0.72, 0, 1)';
  const current = $('.reader-inner', sheetBody);
  current.style.transform = '';
  if (reduceMotion.matches) { openStory(selected[deskId] + step); return; }
  sliding = true;
  peek(current);
  current.animate([{ transform: `translateX(${fromX}px)` }, { transform: `translateX(${-step * w}px)` }], { duration: 320, easing: ease })
    .onfinish = () => {
      sliding = false;
      if (!sheet.classList.contains('is-open')) return; // 넘어가는 사이에 시트를 닫았으면 다시 열지 않는다
      openStory(selected[deskId] + step); // 옆 기사가 이미 제자리에 와 있으니 그대로 바꿔 끼운다
    };
}

let touch = null;
sheetBody.addEventListener('touchstart', (e) => {
  if (e.touches.length > 1) { touch = null; return; }
  const p = e.touches[0];
  touch = { x0: p.clientX, y0: p.clientY, x: p.clientX, y: p.clientY, t: e.timeStamp, vx: 0, vy: 0, dx: 0, dy: 0, mode: null, atTop: sheetBody.scrollTop <= 0 };
}, { passive: true });

sheetBody.addEventListener('touchmove', (e) => {
  if (!touch) return;
  const p = e.touches[0];
  const dt = Math.max(1, e.timeStamp - touch.t);
  touch.vx = (p.clientX - touch.x) / dt;
  touch.vy = (p.clientY - touch.y) / dt;
  touch.x = p.clientX;
  touch.y = p.clientY;
  touch.t = e.timeStamp;
  touch.dx = p.clientX - touch.x0;
  touch.dy = p.clientY - touch.y0;
  if (!touch.mode) {
    if (Math.hypot(touch.dx, touch.dy) < 10) return; // 10px 움직이기 전엔 방향을 정하지 않는다
    const horizontal = Math.abs(touch.dx) > Math.abs(touch.dy);
    touch.mode = horizontal ? (sheet.dataset.kind === 'story' ? 'swipe' : 'none')
      : touch.dy > 0 && touch.atTop && sheetBody.scrollTop <= 0 ? 'dismiss' : 'none';
    if (touch.mode === 'dismiss') sheet.classList.add('is-dragging');
  }
  if (touch.mode === 'none') return;
  e.preventDefault();
  if (touch.mode === 'dismiss') {
    sheet.style.transform = `translateY(${Math.max(0, touch.dy)}px)`;
  } else {
    const inner = $('.reader-inner', sheetBody);
    peek(inner);
    const x = canStep(touch.dx < 0 ? 1 : -1) ? touch.dx : rubber(touch.dx, sheetBody.clientWidth);
    inner.style.transform = `translateX(${x}px)`;
  }
}, { passive: false });

function endTouch() {
  if (!touch) return;
  const { mode, dx, dy, vx, vy } = touch;
  touch = null;
  if (mode === 'dismiss') {
    sheet.classList.remove('is-dragging');
    if (dy > 40 && dy + vy * 499 > sheet.offsetHeight * 0.3) closeSheet(); // 놓을 때의 속도로 멈출 위치를 내다본다
    else sheet.style.transform = '';
  } else if (mode === 'swipe') {
    const inner = $('.reader-inner', sheetBody);
    const w = sheetBody.clientWidth;
    const projected = dx + vx * 499;
    const step = Math.abs(dx) < 40 ? 0 : projected < -w * 0.3 ? 1 : projected > w * 0.3 ? -1 : 0; // 살짝 스친 건 무시
    if (step && canStep(step)) slideStory(step, dx);
    else {
      const from = inner.style.transform;
      inner.style.transform = '';
      inner.animate([{ transform: from || 'none' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
        .onfinish = () => inner.style.transform || unpeek(inner); // 그새 다시 밀기 시작했으면 옆 기사를 남겨 둔다
    }
  }
}
sheetBody.addEventListener('touchend', endTouch);
sheetBody.addEventListener('touchcancel', endTouch);

// ---------- 테마 ----------

// 라이트·다크 두 가지만. 기본은 라이트 (기기 설정은 따르지 않는다)
const THEMES = ['light', 'dark'];
const THEME_LABEL = { light: '라이트', dark: '다크' };
let theme = store.get('theme') === 'dark' ? 'dark' : 'light';

function applyTheme() {
  const root = document.documentElement;
  if (theme === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  store.set('theme', theme);
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#0e0f12' : '#f4f2ef';
  $$('[data-theme-toggle]').forEach((b) => {
    b.innerHTML = svg(ICON[theme === 'dark' ? 'moon' : 'sun']);
    b.setAttribute('aria-label', `테마: ${THEME_LABEL[theme]}`);
    b.title = `테마: ${THEME_LABEL[theme]}`;
  });
}
const cycleTheme = () => { theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]; applyTheme(); };

// ---------- 입력 ----------

document.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.deskTab) selectDesk(t.dataset.deskTab);
  else if (t.dataset.story !== undefined) {
    if (deskId !== t.closest('.desk').dataset.desk) selectDesk(t.closest('.desk').dataset.desk);
    openStory(+t.dataset.story);
  } else if (t.dataset.step) {
    const step = +t.dataset.step;
    sheet.classList.contains('is-open') ? slideStory(step) : openStory(selected[deskId] + step);
  }
  else if (t.dataset.chip !== undefined) toggleChip(t);
  else if (t.dataset.impact !== undefined) toggleImpact(t);
  else if (t.dataset.openDesk) selectDesk(t.dataset.openDesk);
  else if (t.dataset.goto) {
    const [id, i] = t.dataset.goto.split(':');
    selectDesk(id);
    openStory(+i);
  }
  else if (t.dataset.date) go(t.dataset.date);
  else if (t.hasAttribute('data-theme-toggle')) cycleTheme();
  else if (t.hasAttribute('data-close')) closeSheet();
  else if (t.id === 'prev-issue') go(issues[issues.indexOf(issue) + 1]?.date);
  else if (t.id === 'next-issue') go(issues[issues.indexOf(issue) - 1]?.date);
  else if (t.id === 'date-button') openSheet(archiveHTML(), 'dates');
  else if (t.id === 'help-button') $('#help').showModal();
});
scrim.addEventListener('click', closeSheet);

const KEY_BY_CODE = { KeyJ: 'j', KeyK: 'k', KeyT: 't', BracketLeft: '[', BracketRight: ']' };

// 홈에서 J: 데스크 순서대로 안 읽은 첫 기사부터 읽기 시작
function openFirstUnread() {
  const withStories = issue.desks.filter((d) => d.stories?.length);
  for (const d of withStories) {
    const i = d.stories.findIndex((_, n) => !isRead(d.id, n));
    if (i >= 0) { selectDesk(d.id); openStory(i); return; }
  }
  if (withStories[0]) { selectDesk(withStories[0].id); openStory(0); }
}

document.addEventListener('keydown', (e) => {
  if (!issue || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
  if (e.key === 'Escape') { closeSheet(); return; }
  if ($('#help').open) return;
  const d = deskOf(deskId);
  // 한글 입력 상태에서는 e.key가 'ㅓ'·'ㅏ'로 온다. 자판 위치(e.code)로 판단해야 입력기와 무관하게 동작한다.
  const key = KEY_BY_CODE[e.code] ?? e.key.toLowerCase();
  if (key === 'j' && deskId === 'home') openFirstUnread();
  else if (key === 'j' || key === 'k') {
    if (!d?.stories?.length) return;
    const cur = selected[deskId];
    const next = cur === undefined ? 0 : cur + (key === 'j' ? 1 : -1);
    openStory(Math.min(d.stories.length - 1, Math.max(0, next)));
  } else if (key === '0') selectDesk('home');
  else if (/^[1-9]$/.test(key) && issue.desks[key - 1]) selectDesk(issue.desks[key - 1].id);
  else if (key === '[') $('#prev-issue').click();
  else if (key === ']') $('#next-issue').click();
  else if (key === 't') cycleTheme();
  else if (key === '?') $('#help').showModal();
  else return;
  e.preventDefault();
});

desktop.addEventListener('change', () => {
  closeSheet();
  selectDesk(deskId, { instant: true });
  placeAllPills();
});
addEventListener('resize', () => {
  if (!desktop.matches && issue) selectDesk(deskId, { instant: true });
  placeAllPills();
});
document.fonts?.ready.then(placeAllPills); // 웹폰트가 늦게 오면 줄 높이가 바뀐다

// ---------- 시작 ----------

applyTheme();
if (issues.length) {
  renderIssue(location.hash.slice(1));
} else {
  $('#date-main').textContent = '아직 발행된 호가 없습니다';
  $('#date-sub').textContent = 'GitHub Actions에서 "Daily Issue" 워크플로를 실행하면 첫 호가 나옵니다.';
  $('#date-button-label').textContent = '발행 전';
  $$('.issue-steps, .archive, #seg').forEach((el) => (el.hidden = true));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
