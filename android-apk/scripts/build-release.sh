#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/35.0.0:$PATH"

if [[ ! -f keystore/mybalance-release.jks ]]; then
  echo "Missing release keystore at keystore/mybalance-release.jks" >&2
  exit 1
fi

python3 scripts/generate_icons.py
./gradlew --no-daemon assembleRelease

APK_SRC="$ROOT/app/build/outputs/apk/release/app-release.apk"
ARTIFACT_DIR="${ARTIFACT_DIR:-/opt/cursor/artifacts}"
mkdir -p "$ARTIFACT_DIR"
cp "$APK_SRC" "$ARTIFACT_DIR/MYBALANCE.apk"

echo "Built $ARTIFACT_DIR/MYBALANCE.apk"
apksigner verify --verbose "$ARTIFACT_DIR/MYBALANCE.apk"
aapt2 dump badging "$ARTIFACT_DIR/MYBALANCE.apk" | head -n 20
ls -lh "$ARTIFACT_DIR/MYBALANCE.apk"
