#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if [ "$#" -eq 1 ] && [ "$1" = "--web-only" ]; then
  exec python3 -B scripts/run_web_tests.py --web-only
fi
[ "$#" -eq 0 ] || exit 2
case "$(cat .release-tracking/active 2>/dev/null || true)" in
  v0.20.[0-4]) export TARGET_EMULATORS="${TARGET_EMULATORS:-1}" ;;
esac
python3 -B scripts/release_tracker.py run verification --group tracker -- python3 -B scripts/test_release_tracker.py
python3 -B scripts/release_tracker.py run verification --group usage -- python3 -B scripts/test_check_codex_usage.py
python3 -B scripts/release_tracker.py run verification --group runner -- python3 -B scripts/test_android_runner.py
exec ./scripts/run_android_tests.sh --release
