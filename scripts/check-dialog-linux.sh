#!/bin/sh
# Tests the Linux dialog and the windows of a released talk in a container, on a hidden screen. Needs a running Docker.
set -eu
cd "$(dirname "$0")/.."
docker build -q -t a2a-test-dialog-linux - < tests/linux/Dockerfile >/dev/null
run() { docker run --rm --init --network none --user node -v "$PWD:/repo:ro" -w /repo a2a-test-dialog-linux "$@"; }
run node --test --test-timeout=60000 tests/linux/dialog.linux.mjs tests/linux/talk.linux.mjs
run node tests/red.mjs linux
