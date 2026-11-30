#!/usr/bin/env bash
# Build a signed release APK of the Mizan app on this machine.
# Needs JDK 17, the Android SDK and ~/.config/mizan/signing.env (created by
# scripts/make-signing-key.sh). Output: apps/mobile/dist/mizan-<version>.apk
# MIZAN_ABIS picks CPU architectures: arm64-v8a (every recent phone, default) or e.g.
# "arm64-v8a,x86_64" to also run on an emulator.
set -euo pipefail
cd "$(dirname "$0")/../apps/mobile"

SIGNING="${MIZAN_SIGNING_ENV:-$HOME/.config/mizan/signing.env}"
[[ -f "$SIGNING" ]] || { echo "missing $SIGNING (run scripts/make-signing-key.sh)" >&2; exit 1; }
# shellcheck disable=SC1090
source "$SIGNING"
export JAVA_HOME="${JAVA_HOME:-$(ls -d "$HOME"/.local/share/jdk/jdk-17* | head -1)}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"

CI=1 pnpm exec expo prebuild --platform android --no-install --clean
cd android
./gradlew --no-daemon assembleRelease \
  -PreactNativeArchitectures="${MIZAN_ABIS:-arm64-v8a}" \
  -PMIZAN_STORE_FILE="$MIZAN_STORE_FILE" -PMIZAN_STORE_PASSWORD="$MIZAN_STORE_PASSWORD" \
  -PMIZAN_KEY_ALIAS="$MIZAN_KEY_ALIAS" -PMIZAN_KEY_PASSWORD="$MIZAN_KEY_PASSWORD"
cd ..
VERSION=$(node -p "require('./app.json').expo.version")
mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk "dist/mizan-$VERSION.apk"
sha256sum "dist/mizan-$VERSION.apk"
