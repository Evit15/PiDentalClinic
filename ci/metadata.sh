#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$BUILD_SOURCEVERSION"
version=$(awk '/^version:/{print $2}' pubspec.yaml)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+\+[0-9]+$ ]]
cd "$BUILD_ARTIFACTSTAGINGDIRECTORY"
printf '%s\n%s\n%s\n' "$BUILD_SOURCEVERSION" "$version" "$BUILD_BUILDID" > provenance.txt
find . -type f ! -path ./SHA256SUMS -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
