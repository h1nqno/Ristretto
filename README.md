# Ristretto

매일 새벽 AI가 데스크별(AI · 한국 증시 · 미국 증시)로 소식을 골라 편집해 주는 개인 신문.
PC에서는 사이드바 · 기사 목록 · 리더 3단으로, 폰에서는 홈 화면에 추가한 PWA로 읽는다.

**매일 새벽 GitHub가 뉴스와 지수를 모아 Claude에게 편집시키고, 그 결과를 파일로 저장하면 Cloudflare가 그 파일로 웹페이지를 만들어 보여준다.**
켜져 있는 서버도 DB도 없다. 데이터는 git에 있고 페이지는 정적 파일이다.

> **검증 상태 (2026-10-08 기준)**
> 확인됨: 맥에서 수집→편집→빌드→미리보기 · Cloudflare 배포 · Access 잠금 · PC 웹과 폰 PWA · 홈 화면 아이콘 ·
> GitHub Actions에서 구독 토큰으로 편집, 지수 5개 수집, 호재·악재 표시, 발행 커밋·push(수동 실행).
> 2026-10-09·10: GitHub 예약이 2~4시간씩 밀려 10시 넘어 실행됨 → 2026-10-13부터 05:00·06:20·07:00·08:00 네 번 걸고 먼저 도는 쪽이 발행. 그래도 늦으면 Cloudflare 예약으로 깨우는 방법을 검토.
> 2026-12-02·03: 예약이 20시간 밀리고 한 묶음은 통째로 빠져 이틀 결호 → 2026-12-04부터 05~20시에 여덟 번 흩어 걸고, 05시 전 실행은 건너뜀.
>
> **GitHub가 매일 커밋하므로, 맥에서 작업하기 전에 항상 `git pull` 부터.**

## 명령

```bash
./start.sh          # 로컬 미리보기 (빌드 → 서버 → 브라우저 열기). 재부팅 후에도 이것만.
./start.sh issue    # 오늘 자를 새로 만든 뒤 미리보기 (구독 사용량 차감, 약 2분)
npm run issue       # 오늘 자 한 부 만들기 (로컬에서는 로그인된 Claude 구독 사용)
npm run build       # public/ 생성
npm run dev         # 빌드 후 http://localhost:4173
```

## 하루의 흐름

```
06:20  ① GitHub가 깨움
         │
         ▼
       ② 수집 ── RSS에서 지난 24시간 기사 + 주요 지수 5개 (AI 안 씀)
         │
         ▼
       ③ 편집 ── 데스크마다 Claude 1번씩, 총 3번 (여기서만 구독 차감)
         │
         ▼
       ④ 저장 ── data/issues/YYYY-MM-DD.json 을 git에 커밋
         │ push
         ▼
       ⑤ Cloudflare가 push를 보고 웹페이지를 새로 만듦 (1~2분)
         │
         ▼
07:00  ⑥ PC / 폰으로 열어서 읽음
```

### ① 깨우기 — [daily.yml](.github/workflows/daily.yml)

GitHub에는 정해진 시각에 명령을 돌려주는 기능(Actions)이 있다. 이 파일은 "매일 06:20에 빈 리눅스 컴퓨터를 하나 빌려 ②~④를 실행하라"는 지시서다. 끝나면 그 컴퓨터는 사라진다. 그래서 켜둘 서버가 없다.

**예약 05:07 · 06:20 · 07:13 · 08:43 · 11:17 · 14:17 · 17:17 · 20:17 (KST)** — GitHub는 예약 실행을 몇 시간씩 늦추거나 건너뛴다. 그래서 낮 동안 고루 걸고(붐비는 정각은 피함), 먼저 도는 것이 발행한다.
- 오늘 자 파일이 이미 있으면 바로 끝난다 → 두 번 발행되지 않고 구독 사용량도 들지 않는다.
- **KST 05시 전이면 건너뛴다.** 밤 예약이 밀려 자정을 넘기면 '오늘'이 다음 날이 되어, 새벽 1시에 기사 없는 호가 나갈 수 있기 때문이다.
- **뉴욕 장이 아직 열려 있으면(평일 09:30~16:15 ET) 건너뛰고 다음 예약에 맡긴다.** 미국 장 마감은 서머타임 05:00 KST, 겨울 06:00 KST라,
  05:00 예약이 정시에 돌면 장중 값이 찍히기 때문이다. 06:20은 겨울에도 마감 뒤라 항상 종가로 찍힌다.
- 수동 실행(Run workflow)은 이 검사를 건너뛰고 항상 새로 만든다.

### ② 수집 — [make-issue.mjs](scripts/make-issue.mjs) 앞부분 · [markets.mjs](scripts/markets.mjs)

- **기사**: [desks.json](data/desks.json)에 적힌 RSS 주소(언론사들이 "새 기사 목록"을 공개하는 주소)를 하나씩 연다.
  지난 24시간 안의, 날짜가 있는 글만 남기고(날짜 없는 글은 옛 글일 수 있어 뺀다) 중복을 지워 데스크당 최대 120건으로 추린다.
  지난 호에 이미 실린 주소는 뺀다. 날짜만 있고 시각이 없는 피드(Claude·Anthropic 블로그)는 `hours: 48`로 창을 넓혀 둔다.
- **지수**: KOSPI · KOSDAQ · NASDAQ · S&P 500 · DOW를 Yahoo Finance 차트 API(비공식)에서 받는다.
  숫자는 Claude를 거치지 않는다. 한 지수를 못 받으면 그 카드만 "불러오지 못함"이 되고 발행은 계속된다.

단순한 코드다. AI는 쓰지 않는다.

### ③ 편집 — make-issue.mjs 뒷부분 · 돈(구독 사용량)이 드는 유일한 단계

데스크마다 Claude에게 이렇게 시킨다:

> "너는 '한국 증시' 데스크 편집자이자 한국 주식시장 리서치 애널리스트다. 지금은 ○월 ○일 07:00 KST. 아래 [1]~[78]번 기사 중 담당 범위에 맞는 것만 골라, 같은 사건끼리 묶어 최대 12개 기사로 정리해라(소식이 적은 날은 적게). 요약에는 사실만, '왜 중요한가'에는 분석만. 각 기사에 근거로 쓴 번호를 달고, 내기 전에 숫자·고유명사가 기사에 있는지 다시 확인해라."

프롬프트는 역할 → 상황(현재 시각) → 규칙 → 할 일 → 최종 점검 순서다. 역할 문장은 `desks.json`의 `role`.

증시 데스크(`desks.json`에서 `impacts: true`)는 기사마다 **호재·악재**도 붙인다:
종목 또는 섹터 + 호재/악재/혼재 + 강도(상·중·하) + 시간축(단기·중장기) + 기사에 나온 원인 한 문장. 같은 종목에 둘이 섞여 우열을 가리기 어려우면 혼재,
주가가 올랐다·내렸다 같은 결과는 이유가 될 수 없고, 근거가 없으면 붙이지 않는다.

AI 데스크(`fullText: true`)는 기사를 고른 뒤 **원문 페이지**를 한 번 더 읽어 기사마다 '핵심 정리' 목록(points)을 붙인다.
RSS 발췌는 몇 줄에서 잘리기 때문이다. 코드가 원문을 받아 본문만 뽑아 Claude에게 한 번 더 넘긴다(데스크당 Claude 호출 2회).
"15가지 패턴" 같은 목록형 글은 항목을 다, 나머지는 요점 3~5개. GeekNews 글은 원문 링크까지 따라간다.
Google News 링크(리다이렉트)·막힌 사이트(403)·자바스크립트로 그리는 페이지는 본문을 못 얻어 요약만 남는다.

안전장치:

- **Claude는 인터넷을 못 본다.** 도구를 꺼 둬서(`--tools ""`) 준 목록 안에서만 편집한다.
- **답은 정해진 양식으로만 받는다.** (overview / keywords / stories(요약·왜 중요한가) + 근거 번호 / impacts)
- **출처 링크는 Claude가 쓰지 않는다.** 코드가 근거 번호로 원래 기사를 찾아 붙이고, 없는 번호를 단 기사는 버린다. 링크가 지어낸 것일 수는 없다.
  단, 요약 문장 안의 내용이 원문과 어긋날 가능성은 남아 있다.
- 호재·악재는 코드가 한 번 더 거른다: 형식이 틀린 것·중복을 버리고, **이유가 주가 움직임인 것**("상승세를 유지함", "주가가 하락함", "매수세가 몰림" 등)을 버리고, 종목당 하나, 기사당 최대 3개.
  걸러내는 표현은 `make-issue.mjs`의 `PRICE_MOVE`.

### ④ 저장 — git이 DB다

결과는 **`data/issues/` 폴더에 날짜별 파일 하나**:

```json
{ "date": "2026-10-08",
  "markets": [{ "name": "KOSPI", "price": 6625.93, "change": -178.2, "changePct": -2.62, "time": "…" }],
  "desks": [
    { "name": "한국 증시",
      "overview": "8일 코스피는 삼성전자가 …",
      "keywords": [{ "term": "외국인·기관 매도", "desc": "…" }],
      "stories": [{ "title": "…", "summary": "…", "why": "…",
                    "sources": [{ "source": "한국경제", "url": "https://…" }],
                    "impacts": [{ "name": "LG전자", "kind": "stock", "effect": "bad", "strength": "mid", "horizon": "short", "reason": "…" }] }] } ] }
```

이걸 내 GitHub 계정 이름(`h-wo9`)으로 main에 커밋·push한다(작성자는 [daily.yml](.github/workflows/daily.yml)의 `git config`). 하루 30~40KB, 1년이면 10MB 남짓. 지우지 않으니 계속 쌓인다.
맥의 `data/issues/`는 `git pull`을 해야 최신 호가 들어온다.

### ⑤ 페이지 만들기 — [build.mjs](scripts/build.mjs)

Cloudflare가 저장소에 새 커밋이 생긴 걸 보고 이 스크립트를 실행한다.
[src/](src/)의 화면 파일들을 복사하고, **최근 30호**(`KEEP = 30`) 데이터를 `index.html` 안에 통째로 넣어 `public/`을 만든다.
아이콘도 HTML 안에 직접 넣는다(폰이 Access 로그인 없이 아이콘을 받으러 오면 막히기 때문). 그 파일들을 그대로 인터넷에 올린다.
30호보다 오래된 호는 git에는 남지만 화면의 "지난 호" 목록에는 나오지 않는다.

### ⑥ 읽기 — [app.js](src/app.js) · [style.css](src/style.css) · [sw.js](src/sw.js)

- 브라우저는 `index.html` 하나를 받는다. 데이터가 이미 안에 있어서 서버에 따로 묻지 않는다.
- **홈**: 지수(PC는 카드 5개, 모바일은 왼쪽으로 흘러가는 한 줄) + 데스크별 2~3줄 요약과 주요 기사 3건.
- **PC**: 사이드바(날짜·데스크·지난 호) | 헤드라인 목록 | 리더. 선택 상자가 고른 항목으로 미끄러진다.
- **모바일**: 아래 탭 바로 홈·데스크 이동, 좌우로 밀어 데스크 넘기기. 기사는 아래에서 올라오는 시트로 열리고,
  시트 안에서 좌우로 밀면 이전·다음 기사, 맨 위에서 끌어내리면 닫힌다.
- **읽음 표시**: 읽은 기사는 흐려지고, 데스크마다 리스트레토 잔이 읽은 만큼 비워진다(안 읽은 수와 같은 방향). 기기마다 따로 기억한다.
- **테마**: 라이트(기본, 살짝 갈색 톤) / 다크(거의 검정). 기기 설정은 따르지 않는다.
- **단축키(PC)**: `J`/`K` 다음·이전 기사(홈에서 `J`는 안 읽은 첫 기사) · `0` 홈 · `1`~`3` 데스크 · `[` `]` 이전·다음 호 · `T` 테마 · `?` 도움말.
  자판 위치로 판단해서 한글 입력 상태에서도 된다.
- `sw.js`는 받은 페이지 사본을 폰에 저장해 둔다. 지하철에서 인터넷이 끊겨도 마지막 호가 열린다.
- 이 모든 것 앞에 Cloudflare Access가 있어서, 허락된 계정으로 로그인해야 들어올 수 있다.

## 무엇을 바꾸려면 어디를

| 하고 싶은 것 | 고칠 곳 |
|------|------|
| 데스크 추가·삭제, 이름, 담당 범위, 뉴스 출처 | [desks.json](data/desks.json) (`role`이 Claude의 역할, `scope`가 담당 범위, `impacts`가 호재·악재 켜기, `fullText`가 원문 핵심 정리 켜기) |
| 편집 방식(기사 수, 요약 길이, 말투, 호재·악재 규칙) | [make-issue.mjs](scripts/make-issue.mjs)의 `promptFor` |
| 지수 목록 | [markets.mjs](scripts/markets.mjs)의 `INDICES` |
| 발행 시각 | [daily.yml](.github/workflows/daily.yml)의 `cron` (UTC 기준 — KST에서 9시간 뺀다) |
| 화면에 싣는 호 수 | [build.mjs](scripts/build.mjs)의 `KEEP` |
| 화면 디자인 · 색 | [style.css](src/style.css) (`:root` 맨 위 색 토큰) · [app.js](src/app.js) |
| 로고 · 앱 아이콘 | [brand/](brand/) (`app-icon.svg` 둥근 모서리, `app-icon-square.svg` 정사각형) → PNG로 뽑아 `src/icons/` |
| 내 맥에서 미리보기 | `./start.sh` (새 호까지 만들려면 `./start.sh issue`) |

이전 로고와 아이콘은 [brand/legacy/](brand/legacy/)에 보관했다(`wordmark.html`을 열면 보인다). `brand/`는 배포되지 않는다.

## 고장 나면

| 상황 | 결과 |
|------|------|
| RSS 한 곳 실패 | 나머지로 발행. 해당 데스크 아래에 "못 가져온 출처: …" 표시 |
| 지수 하나 실패 | 그 카드만 "불러오지 못함". 발행은 계속 |
| 한 데스크 편집 실패 | 그 데스크 자리에 실패 사유 표시 |
| 전부 실패 (토큰 만료, 사용 한도 등) | 발행 안 함. GitHub가 **실패 메일**을 보내고, 사이트에는 어제 호가 그대로 남음 |

빈 신문이 "오늘은 소식 없음"처럼 보이는 일은 없게 만들었다.

## 왜 이렇게 만들었나

- **AI 웹 검색 대신 RSS** — AI에게 "뉴스 찾아와"를 맡기면 옛 기사가 섞이거나 출처가 틀린다. 모으는 건 코드가, 편집만 AI가.
- **지수는 시세 데이터에서 직접** — 숫자를 AI가 쓰게 두면 틀릴 수 있다. 실시간이 아니라 발행 시각의 스냅샷이다(켜둘 서버가 필요 없도록).
- **DB 대신 git 파일** — 하루 한 번 쓰고 혼자 읽는 데이터라 DB가 할 일이 없다. 지난 호 보기·되돌리기는 git이 공짜로 해준다.
- **API 대신 `claude -p` + 구독 토큰** — "내 Claude 사용량에서 차감"이 처음 조건이었으니까. API 키 없이 `CLAUDE_CODE_OAUTH_TOKEN` 하나로 GitHub 서버에서도 구독으로 돈다.

## 배포 (처음 한 번)

1. **GitHub 비공개 저장소**를 만들고 이 폴더를 push.
2. **구독 토큰** — 터미널에서 `claude setup-token` → 출력된 토큰을
   repo Settings → Secrets and variables → Actions → `CLAUDE_CODE_OAUTH_TOKEN` 로 저장. 유효기간 1년.
   (줄바꿈 주의: 아래 "Claude 계정 바꾸기" 2단계 참고)
3. **Cloudflare** — Workers & Pages → Create → Import a repository → 이 저장소.
   Worker 이름 `ristretto`(wrangler.jsonc와 같아야 함), Build command `node scripts/build.mjs`, Deploy command `npx wrangler deploy`.
4. **Cloudflare Access (빼면 안 됨)** — repo가 비공개여도 배포 URL은 누구나 열린다.
   Workers & Pages → `ristretto` → Access 탭 → Protect this Worker behind Access → **All traffic** → 정책 **Cloudflare account** →
   **Session Duration은 길게(예: 1개월)** — 짧으면 폰 PWA에서 자꾸 로그인을 다시 묻는다.
   정책에 `Email domain`(예: naver.com)을 고르면 그 도메인 전체가 들어올 수 있으니 고르지 않는다.
5. Actions 탭 → "Daily Issue" → Run workflow 로 첫 호를 발행해 본다.

## Claude 계정 바꾸기

계정은 두 곳에 **따로** 연결돼 있다. 맥 로그인만 바꾸면 매일 아침 발행은 계속 옛 계정에서 차감된다.

| 어디 | 무엇에 쓰이나 | 바꾸는 법 |
|------|--------------|----------|
| 맥의 Claude Code 로그인 | `./start.sh issue` (로컬) | `claude` 실행 → `/logout` → `/login` → `/status`로 확인 |
| GitHub Secret `CLAUDE_CODE_OAUTH_TOKEN` | 매일 06:20 자동 발행 | 아래 순서 |

1. 브라우저의 claude.ai를 **새 계정으로 먼저 로그인** — `setup-token`은 브라우저에 로그인된 계정으로 토큰을 만든다.
2. 터미널에서 `claude setup-token` → 출력된 토큰 복사.
   터미널이 80자에서 줄을 꺾어 보여 줘서 **줄바꿈이 같이 복사된다**(첫 실행이 이걸로 실패했다).
   복사한 뒤 `pbpaste | tr -d '\n\r ' | pbcopy` 로 줄바꿈을 지우고, `pbpaste | wc -c` 가 110인지 확인.
3. repo Settings → Secrets and variables → Actions → `CLAUDE_CODE_OAUTH_TOKEN` → Update.
4. Actions → "Daily Issue" → Run workflow 로 한 번 돌려 새 계정 사용량이 늘었는지 확인.

코드는 고칠 게 없다. **옛 토큰은 Secret에서 지워도 만료일(발급 후 1년)까지 유효하다** — 옛 계정을 넘기거나 해지할 거면 아래 "토큰 폐기"로 없앤다.

### 토큰 폐기

- **옛 계정으로** claude.ai 로그인 → `https://claude.ai/settings/claude-code` → 해당 토큰 폐기.
  토큰이 전부 "Claude Code"라는 같은 이름으로 보이므로 **연결 시각**으로 고른다.
- claude.ai의 "모든 세션에서 로그아웃"은 브라우저 세션만 끊고 이 토큰은 못 끊는다.
- 폐기가 바로 안 먹었다는 사용자 보고가 있다. 확인하려면 터미널에서
  `CLAUDE_CODE_OAUTH_TOKEN='옛 토큰' claude -p hi` — 인증 오류가 나야 정상.
  계속 동작하면 support@anthropic.com 에 폐기를 요청한다.

(2026-10 기준. 공식 문서에 폐기 절차가 없어 사용자 보고로 정리한 것이라 메뉴 위치가 바뀌었을 수 있다.)

## 서비스 완전히 지우기

**순서가 중요하다.** 만드는 쪽(GitHub)부터 멈추고, 보여주는 쪽(Cloudflare), 저장소, 내 기기 순으로 지운다.

1. **자동 발행 멈추기** — GitHub repo → Actions → "Daily Issue" → 오른쪽 `⋯` → Disable workflow.
   지우는 도중에 06:20 실행이 끼어들지 않게 맨 먼저 한다.
2. **구독 토큰 폐기** — 위 "토큰 폐기" 그대로. **Secret이나 저장소를 지워도 토큰은 1년간 살아 있다.** 이 단계를 빼먹으면 안 된다.
3. **Cloudflare Worker 삭제** — Workers & Pages → `ristretto` → 설정 → 맨 아래 삭제.
   이 순간부터 `ristretto.smfwn531.workers.dev` 가 열리지 않는다.
4. **Access 정리** — Zero Trust → Access → Applications 에 `ristretto` 관련 앱이 남아 있으면 삭제.
   Zero Trust를 이것 때문에만 만들었고 결제 수단을 등록했다면, Zero Trust → 설정 → 결제에서 결제 수단도 지운다(선택).
5. **GitHub ↔ Cloudflare 연결 끊기** — GitHub → 프로필 Settings → Applications → Installed GitHub Apps →
   Cloudflare Workers and Pages → Configure → 이 저장소만 빼거나, 다른 데서 안 쓰면 Uninstall.
6. **저장소 삭제** — 지난 신문을 남기고 싶으면 **먼저** `data/issues/` 폴더를 복사해 둔다.
   repo → Settings → General → 맨 아래 Danger Zone → Delete this repository. **되돌릴 수 없다.**
7. **내 기기**
   - 폰: 홈 화면의 ristretto 아이콘 삭제.
   - 맥: 프로젝트 폴더 삭제.
   - 맥(선택): 이 프로젝트의 Claude Code 대화 기록 — `~/.claude/projects/` 안에서 이름에 `Ristretto`가 든 폴더.

**다 지워졌는지 확인**: 배포 주소가 열리지 않고, GitHub에서 저장소가 404이고, claude.ai Claude Code 설정에 해당 토큰이 없으면 끝.
맥의 Claude Code 로그인(`claude`)은 이 서비스와 무관하니 그대로 둬도 된다.

## 알아둘 것

- GitHub 예약 실행은 늦어지거나 건너뛸 수 있다.
- 비공개 저장소는 Actions 무료 시간(월 2,000분) 안에서 돈다. 한 번에 3분 남짓이라 월 100분 정도.
- 구독 토큰은 1년짜리다. 만료되면 발행이 실패하고 GitHub이 메일로 알려 준다 — 위 "Claude 계정 바꾸기"의 2~4단계로 갱신.
- 토큰은 구독 사용량에서 차감된다. 하루 3회 편집 호출이라 평소 사용에 비해 작다.
- 폰 홈 화면의 아이콘과 이름은 **추가할 때 저장**된다. 바꾼 뒤에는 홈 화면에서 지우고 다시 추가해야 보인다.
- Yahoo Finance 지수 API는 비공식이라 언젠가 막힐 수 있다. 막히면 지수 카드만 "불러오지 못함"이 된다.
