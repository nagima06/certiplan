#!/usr/bin/env bash
# 로컬 PostgreSQL 16 임시 클러스터를 띄워 마이그레이션 + 시드 + RLS 테스트를 실행한다.
# 필요: PostgreSQL 16 서버 바이너리 (/usr/lib/postgresql/16/bin), root 로 실행 시 postgres 사용자
set -euo pipefail
PGBIN=${PGBIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d)
PORT=${PGPORT_TEST:-54329}
RUN_AS=()
if [ "$(id -u)" = "0" ]; then chown postgres "$DIR"; RUN_AS=(sudo -u postgres); command -v sudo >/dev/null || RUN_AS=(su postgres -s /bin/bash -c); fi
run() { if [ "${RUN_AS[0]:-}" = "su" ]; then su postgres -s /bin/bash -c "$*"; elif [ ${#RUN_AS[@]} -gt 0 ]; then "${RUN_AS[@]}" "$@"; else "$@"; fi; }
run "$PGBIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
run "$PGBIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
trap 'run "$PGBIN/pg_ctl" -D "$DIR/data" stop -m fast >/dev/null; rm -rf "$DIR"' EXIT
export DATABASE_URL="postgresql://postgres@localhost/postgres?host=$DIR&port=$PORT"
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f tests/db/supabase-shim.sql
for f in $(ls supabase/migrations/*.sql | sort); do psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$f"; echo "  applied $f"; done
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f supabase/seed.sql
echo "✔ 마이그레이션 및 시드 적용 완료"
npx vitest run tests/db --no-file-parallelism
