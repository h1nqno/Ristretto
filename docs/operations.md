# 운영 문서

배포, 계정 교체, 삭제 절차와 운영하며 적어 둔 메모다. 서비스 소개는 [README](../README.md)에 있다.

> **검증 상태 (2026-10-08 기준)**
> 확인됨: 맥에서 수집→편집→빌드→미리보기 · Cloudflare 배포 · Access 잠금 · PC 웹과 폰 PWA · 홈 화면 아이콘 ·
> GitHub Actions에서 구독 토큰으로 편집, 지수 5개 수집, 호재·악재 표시, 발행 커밋·push(수동 실행).
> 2026-10-09·10: GitHub 예약이 2~4시간씩 밀려 10시 넘어 실행됨 → 2026-10-13부터 05:00·06:20·07:00·08:00 네 번 걸고 먼저 도는 쪽이 발행. 그래도 늦으면 Cloudflare 예약으로 깨우는 방법을 검토.
> 2026-12-02·03: 예약이 20시간 밀리고 한 묶음은 통째로 빠져 이틀 결호 → 2026-12-04부터 05~20시에 여덟 번 흩어 걸고, 05시 전 실행은 건너뜀.
>
> **GitHub가 매일 커밋하므로, 맥에서 작업하기 전에 항상 `git pull` 부터.**

## 무엇을 바꾸려면 어디를

| 하고 싶은 것 | 고칠 곳 |
|------|------|
| 데스크 추가·삭제, 이름, 담당 범위, 뉴스 출처 | [desks.json](../data/desks.json) (`role`이 Claude의 역할, `scope`가 담당 범위, `impacts`가 호재·악재 켜기, `fullText`가 원문 핵심 정리 켜기) |
| 편집 방식(기사 수, 요약 길이, 말투, 호재·악재 규칙) | [make-issue.mjs](../scripts/make-issue.mjs)의 `promptFor` |
| 지수 목록 | [markets.mjs](../scripts/markets.mjs)의 `INDICES` |
| 발행 시각 | [daily.yml](../.github/workflows/daily.yml)의 `cron` (UTC 기준 — KST에서 9시간 뺀다) |
| 화면에 싣는 호 수 | [build.mjs](../scripts/build.mjs)의 `KEEP` |
| 화면 디자인 · 색 | [style.css](../src/style.css) (`:root` 맨 위 색 토큰) · [app.js](../src/app.js) |
| 로고 · 앱 아이콘 | [brand/](../brand/) (`app-icon.svg` 둥근 모서리, `app-icon-square.svg` 정사각형) → PNG로 뽑아 `src/icons/` |
| 내 맥에서 미리보기 | `./start.sh` (새 호까지 만들려면 `./start.sh issue`) |

이전 로고와 아이콘은 [brand/legacy/](../brand/legacy/)에 보관했다(`wordmark.html`을 열면 보인다). `brand/`는 배포되지 않는다.

## 배포 (처음 한 번)

1. **GitHub 저장소**를 만들고 이 폴더를 push.
2. **구독 토큰** — 터미널에서 `claude setup-token` → 출력된 토큰을
   repo Settings → Secrets and variables → Actions → `CLAUDE_CODE_OAUTH_TOKEN` 로 저장. 유효기간 1년.
   (줄바꿈 주의: 아래 "Claude 계정 바꾸기" 2단계 참고)
3. **Cloudflare** — Workers & Pages → Create → Import a repository → 이 저장소.
   Worker 이름 `ristretto`(wrangler.jsonc와 같아야 함), Build command `node scripts/build.mjs`, Deploy command `npx wrangler deploy`.
4. **Cloudflare Access (빼면 안 됨)** — 걸지 않으면 배포 URL은 누구나 열린다.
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
- 저장소가 공개라 Actions 사용 시간에 요금이 붙지 않는다. 비공개로 되돌리면 무료 시간(월 2,000분) 안에서 돈다. 한 번에 3분 남짓이라 월 100분 정도.
- 구독 토큰은 1년짜리다. 만료되면 발행이 실패하고 GitHub이 메일로 알려 준다 — 위 "Claude 계정 바꾸기"의 2~4단계로 갱신.
- 토큰은 구독 사용량에서 차감된다. 하루 3회 편집 호출이라 평소 사용에 비해 작다.
- 폰 홈 화면의 아이콘과 이름은 **추가할 때 저장**된다. 바꾼 뒤에는 홈 화면에서 지우고 다시 추가해야 보인다.
- Yahoo Finance 지수 API는 비공식이라 언젠가 막힐 수 있다. 막히면 지수 카드만 "불러오지 못함"이 된다.
