#!/bin/sh
# Runs tests/e2e/nebula.mjs (Phase 2: a call over Nebula between two
# separate networks) inside a private user + network namespace (Linux).
#   CALLS_TEST_HOST=/path/to/newbound-host NEBULA_BIN=/dir/with/nebula tests/e2e/run-nebula.sh
here=$(cd "$(dirname "$0")" && pwd)
exec unshare -rn node "$here/nebula.mjs"
