#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
python3 -B scripts/test_check_codex_usage.py
python3 -B scripts/test_android_runner.py
exec ./scripts/run_android_tests.sh --release
