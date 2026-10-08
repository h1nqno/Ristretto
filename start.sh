#!/usr/bin/env bash
# 로컬 미리보기. 배포본(Cloudflare)은 이 PC와 무관하게 돌아가므로 이건 내 맥에서 볼 때만 쓴다.
#   ./start.sh         빌드 후 http://localhost:4173 열기
#   ./start.sh issue   오늘 자를 새로 만든 뒤(구독 사용량 차감, 약 2분) 빌드·열기
set -euo pipefail
cd "$(dirname "$0")"

PORT=4173

if [[ "${1:-}" == "issue" ]]; then
  node scripts/make-issue.mjs
fi

node scripts/build.mjs

if lsof -ti tcp:$PORT >/dev/null 2>&1; then
  echo "Port $PORT is already in use. Stop it and retry: kill \$(lsof -ti tcp:$PORT)"
  exit 1
fi

(sleep 1 && open "http://localhost:$PORT") &
echo "http://localhost:$PORT  (Ctrl+C to stop)"
exec python3 -m http.server $PORT -d public
