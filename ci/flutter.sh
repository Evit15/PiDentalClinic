#!/usr/bin/env bash
set -euo pipefail
flutter --version --machine | python3 -c 'import json,sys;sys.exit(json.load(sys.stdin)["frameworkVersion"]!="3.50.4")'
java -version 2>&1 | grep -q 'version "17\.'
flutter pub get --enforce-lockfile
dart format --output=none --set-exit-if-changed lib test integration_test
flutter analyze --no-pub
flutter test --no-pub --reporter failures-only
