#!/usr/bin/env bash
set -euo pipefail
[[ "$API_BASE_URL" =~ ^https://[a-z0-9.-]+$ ]]
grep -Fqx "val prodApi = \"$API_BASE_URL\"" android/app/build.gradle.kts
version=$(awk '/^version:/{print $2}' pubspec.yaml)
code=${version#*+}
[[ "$code" =~ ^[1-9][0-9]*$ && "$LAST_CODE" =~ ^[0-9]+$ ]]
((code > LAST_CODE))
# Provision the exact wrapper independently on the disposable agent.
gradle -p android wrapper --gradle-version 9.5.0 --distribution-type all >/dev/null 2>&1
git diff --quiet -- android/gradle/wrapper/gradle-wrapper.properties
for type in apk appbundle; do
  flutter build "$type" --no-pub --release --flavor prod --dart-define="API_BASE_URL=$API_BASE_URL" >/dev/null 2>&1
done
apk=build/app/outputs/flutter-apk/app-prod-release.apk
aab=build/app/outputs/bundle/prodRelease/app-prod-release.aab
pin=81e2cf70e04f66b7c4863577fa2c9187dce868f30eeb01a9ab21ed097830dd26
apksigner verify --print-certs "$apk" | grep -Fx "Signer #1 certificate SHA-256 digest: $pin"
jarsigner -verify -verbose -certs "$aab" | awk '/unsigned entries/{bad=1} /jar verified\./{ok=1} END{exit (!ok || bad)}'
keytool -printcert -jarfile "$aab" | tr -d ':' | tr A-F a-f | grep -F "$pin"
test "$(apkanalyzer manifest application-id "$apk")" = "$ANDROID_PACKAGE_NAME"
test "$(apkanalyzer manifest version-code "$apk")" = "$code"
test "$(apkanalyzer manifest version-name "$apk")" = "${version%+*}"
for attr in package android:versionName android:versionCode; do
  case "$attr" in
    package) expected=$ANDROID_PACKAGE_NAME ;;
    *Name) expected=${version%+*} ;;
    *Code) expected=$code ;;
  esac
  test "$(bundletool dump manifest --bundle="$aab" --xpath="/manifest/@$attr")" = "$expected"
done
cp "$apk" "$aab" "$BUILD_ARTIFACTSTAGINGDIRECTORY/"
bash ci/metadata.sh
