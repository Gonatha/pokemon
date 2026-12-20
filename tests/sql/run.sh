#!/usr/bin/env bash
# Tests du schéma Supabase (supabase-setup.sql) sur un vrai PostgreSQL.
#  - Si DATABASE_URL est défini (ex. service PostgreSQL de la CI), il est utilisé.
#  - Sinon, un serveur PostgreSQL temporaire est lancé localement (binaires PostgreSQL requis).
# Un faux schéma « auth » imite celui de Supabase (auth.users, auth.uid(), rôles anon / authenticated).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

cleanup() { :; }
if [ -z "${DATABASE_URL:-}" ]; then
  BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
  [ -n "$BIN" ] || BIN="$(dirname "$(command -v initdb || command -v pg_ctl)")"
  TMP="$(mktemp -d /tmp/cardfolio-pg.XXXXXX)"
  RUN=()
  if [ "$(id -u)" = "0" ]; then chown postgres "$TMP"; RUN=(runuser -u postgres --); fi
  "${RUN[@]}" "$BIN/initdb" -D "$TMP/data" -A trust -U postgres >/dev/null
  PORT=$(( 54000 + RANDOM % 1000 ))
  "${RUN[@]}" "$BIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
  cleanup() { "${RUN[@]}" "$BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
  export DATABASE_URL="postgresql://postgres@/postgres?host=$TMP&port=$PORT"
fi
trap cleanup EXIT

export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
PSQL=(psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f "$HERE/supabase-stub.sql"
"${PSQL[@]}" -f "$ROOT/supabase-setup.sql"
"${PSQL[@]}" -f "$ROOT/supabase-setup.sql"      # le script doit pouvoir être relancé
"${PSQL[@]}" -o /dev/null -f "$HERE/security.test.sql"    # garde-fous : RLS, search_path, droits anon
"${PSQL[@]}" -o /dev/null -f "$HERE/schema.test.sql"
echo "Tests SQL : OK"
