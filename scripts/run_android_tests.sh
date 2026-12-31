#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$(sed -n 's/^sdk.dir=//p' android/local.properties 2>/dev/null || true)}}
export ANDROID_HOME="${sdk:-$HOME/Library/Android/sdk}"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
if [ "${1:-}" = "--benchmark" ]; then exec python3 -B -u scripts/benchmark_android.py; fi
exec python3 -B -u scripts/test_all.py "$@"
