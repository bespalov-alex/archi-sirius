#!/bin/bash
set -euo pipefail
umask 077
resources="$(cd "$(dirname "$0")" && pwd)"
data="$HOME/Library/Application Support/Archi Sirius"
pg="$resources/postgres/bin"
database="$data/spaces-v1/postgres-17"
mkdir -p "$data/spaces-v1"
mkdir -p "$data"
exec 3>&1
exec >>"$data/server.log" 2>&1

java_pid=""
pg_running=false
cleanup() {
  if [[ -n "$java_pid" ]]; then
    kill "$java_pid" 2>/dev/null || true
    wait "$java_pid" 2>/dev/null || true
  fi
  if $pg_running; then "$pg/pg_ctl" -D "$database" -m fast -w stop || true; fi
}
trap cleanup EXIT
trap 'exit 0' TERM INT HUP

serve_local_files() {
  local port=$((25000 + RANDOM % 14000))
  "$resources/java/bin/java" -m jdk.httpserver -b 127.0.0.1 -p "$port" \
    -d "$resources/server/BOOT-INF/classes/static" &
  java_pid=$!
  for attempt in {1..40}; do
    kill -0 "$java_pid" || exit 1
    if /usr/bin/curl --noproxy '*' --silent --fail "http://127.0.0.1:$port/archistudio/catalog.json" >/dev/null; then
      echo "$port" >&3
      exec 3>&-
      wait "$java_pid"
      exit
    fi
    sleep 0.25
  done
  exit 1
}
if [[ "${ARCHI_SIRIUS_LOCAL_ONLY:-0}" == 1 ]]; then serve_local_files; fi

if [[ ! -s "$data/db-password" ]]; then
  /usr/bin/uuidgen > "$data/db-password"
fi
if [[ ! -f "$database/PG_VERSION" ]]; then
  "$pg/initdb" -D "$database" --username=postgres --encoding=UTF8 --locale=C \
    --auth-local=trust --auth-host=scram-sha-256 --pwfile="$data/db-password" || serve_local_files
fi

for attempt in {1..6}; do
  db_port=$((40000 + RANDOM % 15000))
  if "$pg/pg_ctl" -D "$database" -o "-h 127.0.0.1 -p $db_port -k ''" -l "$data/postgres.log" -w start; then
    pg_running=true
    break
  fi
done
if ! $pg_running; then serve_local_files; fi

export SERVER_ADDRESS=127.0.0.1
export MANAGEMENT_HEALTH_ELASTICSEARCH_ENABLED=false
export SPRING_DATASOURCE_USERNAME=postgres
export SPRING_DATASOURCE_PASSWORD="$(<"$data/db-password")"
export SPRING_DATASOURCE_URL="jdbc:postgresql://127.0.0.1:$db_port/postgres"
export SIRIUS_COMPONENTS_CORS_ALLOWEDORIGINPATTERNS='http://127.0.0.1:*'
export SPRING_SERVLET_MULTIPART_MAX_FILE_SIZE=30MB
export SPRING_SERVLET_MULTIPART_MAX_REQUEST_SIZE=31MB
export SERVER_PORT=$((25000 + RANDOM % 14000))
"$resources/java/bin/java" -Xmx2g \
    -cp "$resources/server/BOOT-INF/classes:$resources/server/BOOT-INF/lib/*" \
    org.eclipse.sirius.web.SiriusWeb &
java_pid=$!

for attempt in {1..120}; do
  kill -0 "$java_pid" || exit 1
  if /usr/bin/curl --noproxy '*' --silent --fail --max-time 2 "http://127.0.0.1:$SERVER_PORT/actuator/health" | /usr/bin/grep -q '"UP"'; then
    echo "$SERVER_PORT" >&3
    exec 3>&-
    wait "$java_pid"
    exit
  fi
  sleep 1
done
echo "Timed out waiting for Sirius Web."
exit 1
