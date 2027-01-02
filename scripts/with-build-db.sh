#!/bin/sh
set -eu

scripts=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
if [ "$#" -eq 0 ]; then
    echo "Usage: $0 COMMAND [ARG...]" >&2
    exit 2
fi

PGDATA=$(mktemp -d)
cleanup() {
    pg_ctl stop -D "$PGDATA" -m immediate -w >/dev/null 2>&1 || true
    rm -rf "$PGDATA"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

initdb --no-locale --encoding=UTF8 -U postgres -A trust -D "$PGDATA" >/dev/null
if ! pg_ctl start -D "$PGDATA" -l "$PGDATA/server.log" -o "-h '' -k $PGDATA -F" -w >/dev/null; then
    cat "$PGDATA/server.log" >&2
    exit 1
fi
export DATABASE_URL="postgresql:///postgres?host=$PGDATA&user=postgres"
export SQLX_OFFLINE=false
psql "$DATABASE_URL" -Xq -v ON_ERROR_STOP=1 -f "$scripts/../apps/db/schema.sql" >&2
"$@"
