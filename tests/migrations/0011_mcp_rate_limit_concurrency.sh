#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

PARALLELISM=20
REQUESTS=40
RESULT_ROOT="$(mktemp -d)"
trap 'rm -rf "$RESULT_ROOT"' EXIT

# This runs only against the disposable PostgreSQL contract database.
# Remove prior MCP test keys so the expected counters are deterministic.
psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 \
  -c "DELETE FROM public.rate_limits WHERE key LIKE 'mcp:v1:%'"

hash_value() {
  printf '%s' "$1" | sha256sum | awk '{print $1}'
}

run_scenario() {
  local name="$1"
  local user_mode="$2"
  local user_limit="$3"
  local client_limit="$4"
  local user_seed="$5"
  local client_seed="$6"
  local output_dir="$RESULT_ROOT/$name"

  mkdir -p "$output_dir"
  export DATABASE_URL RESULT_DIR="$output_dir" USER_MODE="$user_mode"
  export USER_SEED="$user_seed" USER_LIMIT="$user_limit"
  export CLIENT_LIMIT="$client_limit"
  CLIENT_KEY_HASH="$(hash_value "$client_seed")"
  export CLIENT_KEY_HASH

  if [[ "$user_mode" == "shared" ]]; then
    USER_KEY_HASH="$(hash_value "$user_seed")"
    export USER_KEY_HASH
  fi

  seq 1 "$REQUESTS" | xargs -r -P "$PARALLELISM" -I '{}' bash -c '
    request_id="$1"
    if [[ "$USER_MODE" == "shared" ]]; then
      user_hash="$USER_KEY_HASH"
    else
      user_hash="$(printf "%s:%s" "$USER_SEED" "$request_id" | sha256sum | awk "{print \$1}")"
    fi

    # SET ROLE proves this works through the trusted server role, not just
    # as the postgres table owner.
    psql "$DATABASE_URL" -X -q -A -t -v ON_ERROR_STOP=1 \
      -c "SET ROLE service_role; SELECT CASE WHEN allowed THEN 1 ELSE 0 END FROM public.consume_citiviser_mcp_rate_limit(\\$\\$\$user_hash\\$\\$, \\$\\$\$CLIENT_KEY_HASH\\$\\$, $USER_LIMIT, $CLIENT_LIMIT, 60); RESET ROLE;" \
      > "$RESULT_DIR/request-${request_id}.txt"
  ' _ {}

  local completed allowed denied expected_allowed
  completed="$(find "$output_dir" -type f -name 'request-*.txt' | wc -l | tr -d ' ')"
  allowed="$(grep -h -x '1' "$output_dir"/*.txt | wc -l | tr -d ' ')"
  denied="$(grep -h -x '0' "$output_dir"/*.txt | wc -l | tr -d ' ')"

  if [[ "$completed" -ne "$REQUESTS" ]]; then
    echo "Expected $REQUESTS concurrent RPC calls for $name; completed $completed"
    exit 1
  fi

  if [[ "$user_mode" == "shared" ]]; then
    expected_allowed="$user_limit"
  else
    expected_allowed="$client_limit"
  fi

  if [[ "$allowed" -ne "$expected_allowed" ]]; then
    echo "Concurrency failure ($name): expected $expected_allowed allowed, got $allowed"
    exit 1
  fi

  if [[ "$((allowed + denied))" -ne "$REQUESTS" ]]; then
    echo "Unexpected RPC result count for $name: allowed=$allowed denied=$denied"
    exit 1
  fi

  echo "$name: $completed parallel calls, $allowed allowed, $denied denied"
}

# One identity/client pair tests the per-user atomic bucket.
run_scenario "shared-user" "shared" 10 100 \
  "citiviser-mcp-concurrency-user" \
  "citiviser-mcp-concurrency-client-a"

# Forty separate user identities sharing one client test the client-wide bucket.
run_scenario "shared-client" "unique" 100 12 \
  "citiviser-mcp-concurrency-user" \
  "citiviser-mcp-concurrency-client-b"

echo "MCP rate-limit concurrency checks passed."
