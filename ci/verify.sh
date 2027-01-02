#!/usr/bin/env bash
# Offline artifact identity checks. Caller supplies trusted run IDs.
set -euo pipefail
test "$BUILD_SOURCEBRANCH" = refs/heads/main
test "$(git rev-parse HEAD)" = "$BUILD_SOURCEVERSION"
version=$(awk '/^version:/{print $2}' pubspec.yaml)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+\+[0-9]+$ ]]
verify_artifact() (
  cd "$PIPELINE_WORKSPACE/$1"
  [[ "$2" =~ ^[0-9]+$ ]]
  test -z "$(find . -type l -print -quit)"
  test -s provenance.txt
  test -s SHA256SUMS
  # Reconstruct from local paths. Do not open paths supplied by an artifact manifest.
  find . -type f ! -path ./SHA256SUMS -print0 | sort -z | xargs -0 sha256sum | cmp -s - SHA256SUMS
  printf '%s\n%s\n%s\n' "$BUILD_SOURCEVERSION" "$version" "$2" | cmp -s - provenance.txt
  shift 2
  for item in "$@"; do test -s "$item"; done
)
verify_artifact build/api "$API_RUN" api.tar
verify_artifact signed/android "$ANDROID_RUN" app-prod-release.apk app-prod-release.aab
verify_artifact site/web "$WEB_RUN" dist/index.html
