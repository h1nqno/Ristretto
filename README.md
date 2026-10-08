# Ristretto

매일 새벽 AI가 데스크별(AI · 한국 주식 · 미국 주식)로 소식을 골라 편집해 주는 개인 신문.
PC에서는 세 데스크를 나란히, 폰에서는 홈 화면에 추가한 PWA로 탭을 넘겨 읽는다.

```
GitHub Actions (매일 06:20 KST)
  RSS 수집 → claude -p 로 데스크별 편집 (내 Claude 구독) → data/issues/YYYY-MM-DD.json 커밋
        ↓ push
Cloudflare Workers Builds: node scripts/build.mjs → public/ (최근 30호를 HTML에 박음)
        ↓
Cloudflare Access 로 나만 접속
```

서버도 DB도 없다. 데이터는 git에 있고 페이지는 정적 파일이다.

## 명령

```bash
./start.sh          # 로컬 미리보기 (빌드 → 서버 → 브라우저 열기). 재부팅 후에도 이것만.
./start.sh issue    # 오늘 자를 새로 만든 뒤 미리보기
npm run issue   # 오늘 자 한 부 만들기 (로컬에서는 로그인된 Claude 구독 사용)
npm run build   # public/ 생성
npm run dev     # 빌드 후 http://localhost:4173
```

데스크와 RSS 소스는 `data/desks.json` 한 곳에서 고친다. `scope`가 Claude에게 주는 담당 범위다.

## 편집 규칙 (scripts/make-issue.mjs)

- 지난 24시간, 날짜가 있는 글만 모은다. 날짜 없는 글은 옛 글일 수 있어 뺀다.
- Claude는 도구 없이(`--tools ""`) 목록만 보고 편집한다. 웹 검색으로 아무거나 끌어오지 않는다.
- 기사마다 근거 번호를 달게 하고, **목록에 없는 번호를 단 기사는 버린다.** 출처 링크는 Claude가 아니라 수집 데이터에서 붙는다.
- 한 데스크가 실패하면 그 데스크에 실패 사유를 싣는다. 전부 실패하면 발행하지 않고 워크플로가 실패한다 — 빈 신문이 "오늘은 소식 없음"처럼 보이지 않게.

## 배포 (처음 한 번)

1. **GitHub 비공개 저장소**를 만들고 이 폴더를 push.
2. **구독 토큰** — 터미널에서 `claude setup-token` → 출력된 토큰을
   repo Settings → Secrets and variables → Actions → `CLAUDE_CODE_OAUTH_TOKEN` 로 저장. 유효기간 1년.
3. **Cloudflare** — Workers & Pages → Create → Import a repository → 이 저장소.
   Build command `node scripts/build.mjs`, Deploy command `npx wrangler deploy`.
4. **Cloudflare Access (빼면 안 됨)** — repo가 비공개여도 배포 URL은 누구나 열린다.
   Zero Trust → Access → Applications → Self-hosted → 배포 도메인(Production·Preview 둘 다) →
   정책: 내 이메일만 Include, One-time PIN. **Session Duration은 길게(예: 1개월)** — 짧으면 폰 PWA에서 자꾸 로그인을 다시 묻는다.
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
   - 폰: 홈 화면의 Ristretto 아이콘 삭제.
   - 맥: 프로젝트 폴더 삭제.
   - 맥(선택): 이 프로젝트의 Claude Code 대화 기록 — `~/.claude/projects/` 안에서 이름에 `Ristretto`가 든 폴더.

**다 지워졌는지 확인**: 배포 주소가 열리지 않고, GitHub에서 저장소가 404이고, claude.ai Claude Code 설정에 해당 토큰이 없으면 끝.
맥의 Claude Code 로그인(`claude`)은 이 서비스와 무관하니 그대로 둬도 된다.

## 알아둘 것

- GitHub 예약 실행은 늦어지거나 건너뛸 수 있다. 06:20은 미국 장 마감(겨울 기준 06:00 KST) 직후라 지수가 종가로 찍히는 가장 이른 시각이다.
- 비공개 저장소는 Actions 무료 시간(월 2,000분) 안에서 돈다. 한 번에 3분 남짓이라 월 100분 정도.
- 구독 토큰은 1년짜리다. 만료되면 발행이 실패하고 GitHub이 메일로 알려 준다 — 위 "Claude 계정 바꾸기"의 2~4단계로 갱신.
- 토큰은 구독 사용량에서 차감된다. 하루 3회 편집 호출이라 평소 사용에 비해 작다.
