#!/bin/sh
# The checks, run from A COPY of the tree (v266; Chip, 29 Dec 2026: "Is there a way to parallelize these suites? Waiting for them means we are
# stalled out for over an hour."). The units read dist/ and src/ where they stand, so a build or an edit during a run changed what was being
# checked, and nothing could be built for the hour a whole run takes. This copies the tree as it is NOW (built: run the build first) to
# /tmp/bench-suite-<time> and runs tests/fast.js --no-build there; the working tree is free the moment the copy is made.
#   sh tools/suite.sh                      everything
#   sh tools/suite.sh --only "smoke,editor"
# The run's own words go to the terminal; tests/last-run.json of the copy is copied back at the end (tests/timings.json is not).
set -e
cd "$(dirname "$0")/.."
[ -f dist/p2-bench.html ] || { echo "no dist/p2-bench.html: build first (npm run build:web)"; exit 1; }
SNAP=${BENCH_SUITE_DIR:-/tmp/bench-suite-$(date +%H%M%S)}
mkdir -p "$SNAP"
tar -c --exclude=./node_modules --exclude=./.git . | tar -x -C "$SNAP"
[ -e node_modules ] && ln -s "$(cd node_modules && pwd -P)" "$SNAP/node_modules"
echo "the checks run from $SNAP (the tree here is free)"
HERE=$(pwd)
cd "$SNAP"
set +e
node tests/fast.js --no-build "$@"
CODE=$?
[ -f tests/last-run.json ] && cp tests/last-run.json "$HERE/tests/last-run.json"
exit $CODE
