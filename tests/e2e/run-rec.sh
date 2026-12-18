#!/bin/sh
# Runs tests/e2e/rec.mjs in a private network namespace (Linux): only
# loopback plus one dummy interface, d0 (10.77.0.1/24), for the media path.
# The instances' LAN discovery stays inside. Three instances, on 34410-34412.
#   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run-rec.sh [name filter]
# Needs Node 22+, Python 3, Chrome, and unprivileged user namespaces
# (Ubuntu 24.04: sysctl kernel.apparmor_restrict_unprivileged_userns=0).
here=$(cd "$(dirname "$0")" && pwd)
exec unshare -rn sh -c "ip link set lo up && ip link add d0 type dummy && ip addr add 10.77.0.1/24 dev d0 && ip link set d0 up && node '$here/rec.mjs' \"\$@\"" sh "$@"
