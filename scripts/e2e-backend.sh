#!/bin/sh
set -eu

: "${BOLUO_E2E_APP_URL:?Set by playwright.config.ts}"
: "${BOLUO_E2E_API_PORT:?Set by playwright.config.ts}"

require() {
    for tool in "$@"; do
        command -v "$tool" >/dev/null || { echo "E2E requires $tool" >&2; exit 1; }
    done
}

require initdb pg_ctl
server=${BOLUO_E2E_SERVER:-}
if [ -z "$server" ]; then
    require cargo node
    "$(dirname "$0")/with-build-db.sh" cargo build -p server
    target_dir=$(cargo metadata --no-deps --format-version 1 | node -p 'JSON.parse(require("node:fs").readFileSync(0)).target_directory')
    server=$target_dir/debug/server
fi
server=$(realpath "$server")
work_dir=$(mktemp -d /tmp/boluo-e2e.XXXXXX)
server_pid=

cleanup() {
    if [ -n "$server_pid" ]; then
        kill "$server_pid" 2>/dev/null || true
        wait "$server_pid" 2>/dev/null || true
    fi
    pg_ctl stop -D "$work_dir/postgres" -m fast -w >/dev/null 2>&1 || true
    rm -rf "$work_dir"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

initdb --no-locale --encoding=UTF8 --username=postgres --auth=trust --pgdata="$work_dir/postgres" >/dev/null
if ! pg_ctl start -D "$work_dir/postgres" -l "$work_dir/postgres.log" -o "-h '' -k $work_dir" -w >/dev/null; then
    cat "$work_dir/postgres.log" >&2
    exit 1
fi

# Launch away from the repository so the server uses only this run's configuration.
cd "$work_dir"
env -i PATH="$PATH" \
    DATABASE_URL="postgresql:///postgres?host=$work_dir&user=postgres" \
    SECRET=ephemeral-boluo-e2e-secret \
    APP_URL="$BOLUO_E2E_APP_URL" SITE_URL="$BOLUO_E2E_APP_URL" \
    "$server" serve --host 127.0.0.1 --port "$BOLUO_E2E_API_PORT" --ci \
    --trusted-proxy 127.0.0.1 --insecure-cookies --disable-disk-cache --space-payload-disk-cache-mb 0 &
server_pid=$!
wait "$server_pid"
