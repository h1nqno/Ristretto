// 빌드 때 박힌 window.ISSUES(최신순)를 그린다. 서버에 묻는 것은 없다.
const issues = window.ISSUES || [];
const $ = (id) => document.getElementById(id);
const esc = (s = '') => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const SHOWN_SOURCES = 3;

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return { long: `${m}월 ${d}일 ${wd}요일`, short: `${m}월 ${d}일 (${wd})`, year: y };
}

function renderSources(sources) {
  const link = (s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener"><span class="src-name">${esc(s.source)}</span><span class="src-title">${esc(s.title)}</span></a></li>`;
  const head = sources.slice(0, SHOWN_SOURCES).map(link).join('');
  const rest = sources.slice(SHOWN_SOURCES);
  return `<ul class="sources">${head}</ul>` + (rest.length
    ? `<details class="more-sources"><summary>출처 ${rest.length}건 더 보기</summary><ul class="sources">${rest.map(link).join('')}</ul></details>`
    : '');
}

function renderDesk(desk) {
  const note = desk.failedFeeds?.length ? `<p class="desk-note">이번 호에 못 가져온 출처: ${esc(desk.failedFeeds.join(', '))}</p>` : '';
  if (desk.error) {
    return `<p class="desk-error">${esc(desk.error)}</p>${note}`;
  }
  const keywords = desk.keywords.length
    ? `<dl class="keywords">${desk.keywords.map((k) => `<div><dt>${esc(k.term)}</dt><dd>${esc(k.desc)}</dd></div>`).join('')}</dl>`
    : '';
  const stories = desk.stories.map((s) => `
    <article class="story">
      <h3>${esc(s.title)}</h3>
      <p>${esc(s.summary)}</p>
      ${renderSources(s.sources)}
    </article>`).join('');
  return `<p class="overview">${esc(desk.overview)}</p>${keywords}<div class="stories">${stories}</div>${note}`;
}

function render(date) {
  const issue = issues.find((i) => i.date === date) || issues[0];
  const idx = issues.indexOf(issue);
  const f = formatDate(issue.date);
  $('date').textContent = f.long;
  const t = new Date(issue.generatedAt);
  $('edition').textContent = `${f.year}년 ${f.long.split(' ').slice(0, 2).join(' ')} ${t.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' })} 편집`;
  document.title = `리스트레토 ${f.short}`;
  $('picker').value = issue.date;
  $('prev').disabled = idx >= issues.length - 1;
  $('next').disabled = idx <= 0;

  $('tabs').innerHTML = issue.desks.map((d) =>
    `<button type="button" role="tab" data-desk="${d.id}" id="tab-${d.id}" aria-controls="desk-${d.id}">${esc(d.name)}</button>`).join('');
  $('desks').innerHTML = issue.desks.map((d) => `
    <section class="desk" id="desk-${d.id}" data-desk="${d.id}" role="tabpanel" aria-labelledby="tab-${d.id}">
      <h2>${esc(d.name)}</h2>
      ${renderDesk(d)}
    </section>`).join('');
  selectDesk(store.get('desk') || issue.desks[0].id);
}

// 모바일에서는 한 데스크만 보인다(CSS). PC에서는 셋 다 보이고 탭이 숨는다.
function selectDesk(id) {
  if (!document.querySelector(`.desk[data-desk="${id}"]`)) id = document.querySelector('.desk').dataset.desk;
  document.querySelectorAll('[data-desk]').forEach((el) => {
    const on = el.dataset.desk === id;
    el.classList.toggle('is-active', on);
    if (el.getAttribute('role') === 'tab') el.setAttribute('aria-selected', on);
  });
  store.set('desk', id);
}

function go(date) {
  history.replaceState(null, '', `#${date}`);
  render(date);
  window.scrollTo(0, 0);
}

if (!issues.length) {
  $('date').textContent = '아직 발행된 호가 없습니다';
  $('edition').textContent = 'GitHub Actions에서 "조간 발행" 워크플로를 실행하면 첫 호가 나옵니다.';
  document.querySelector('.issue-nav').hidden = true;
} else {
  $('picker').innerHTML = issues.map((i) => `<option value="${i.date}">${formatDate(i.date).short}</option>`).join('');
  $('picker').addEventListener('change', (e) => go(e.target.value));
  $('prev').addEventListener('click', () => go(issues[issues.findIndex((i) => i.date === $('picker').value) + 1].date));
  $('next').addEventListener('click', () => go(issues[issues.findIndex((i) => i.date === $('picker').value) - 1].date));
  $('tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[role="tab"]');
    if (b) { selectDesk(b.dataset.desk); window.scrollTo(0, 0); }
  });
  render(location.hash.slice(1));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
