#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
python3 -B scripts/release_tracker.py run verification --group tracker -- python3 -B scripts/test_release_tracker.py
python3 -B scripts/release_tracker.py run verification --group usage -- python3 -B scripts/test_check_codex_usage.py
python3 -B scripts/release_tracker.py run verification --group runner -- python3 -B scripts/test_android_runner.py
exec ./scripts/run_android_tests.sh --release
