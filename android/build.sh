#!/usr/bin/env bash
# Build the City Drive KH APK (WebView + loopback asset server).
# Needs JDK 17, Android SDK platform 34 and build-tools 34.0.0.
set -euo pipefail
cd "$(dirname "$0")"

ROOT="$(cd .. && pwd)"
SDK="${ANDROID_SDK_ROOT:-/tmp/android-build/sdk}"
JAVA_HOME="${JAVA_HOME:-/tmp/android-build/jdk-17.0.21.1+2}"
BT="$SDK/build-tools/34.0.0"
AJ="$SDK/platforms/android-34/android.jar"
export JAVA_HOME
export PATH="$JAVA_HOME/bin:$PATH"

for tool in "$JAVA_HOME/bin/javac" "$AJ" "$BT/aapt2" "$BT/d8" "$BT/zipalign" "$BT/apksigner"; do
  [ -e "$tool" ] || { echo "missing build tool: $tool" >&2; exit 1; }
done

echo "[1/6] stage web assets"
rm -rf build
mkdir -p build/assets/www build/classes build/dex build/res
cp "$ROOT/index.html" "$ROOT/character3d.js" "$ROOT/engine.js" build/assets/www/
cp -r "$ROOT/assets" "$ROOT/vendor" build/assets/www/
du -sh build/assets/www

echo "[2/6] compile resources + link assets"
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$AJ" \
  --manifest AndroidManifest.xml \
  -A build/assets build/res.zip \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 2 --version-name 2.0

echo "[3/6] compile Java"
find src -name '*.java' > build/sources.txt
"$JAVA_HOME/bin/javac" -source 8 -target 8 -classpath "$AJ" -d build/classes @build/sources.txt
"$BT/d8" --lib "$AJ" --min-api 24 --output build/dex $(find build/classes -name '*.class') > /dev/null
cp build/dex/classes.dex build/classes.dex

echo "[4/6] add dex to APK"
(cd build && zip -q base.apk classes.dex)
unzip -l build/base.apk | grep -q 'assets/www/index.html'
unzip -l build/base.apk | grep -q 'assets/www/assets/ui/loading.jpg'

echo "[5/6] align"
"$BT/zipalign" -f 4 build/base.apk build/aligned.apk

echo "[6/6] sign"
# Keep the debug key outside build/ so later versions can install as updates.
if [ ! -f debug.keystore ]; then
  keytool -genkeypair -keystore debug.keystore -storepass android -keypass android \
    -alias androiddebugkey -dname "CN=Android Debug,O=Android,C=US" \
    -keyalg RSA -keysize 2048 -validity 10000 > /dev/null 2>&1
fi
"$BT/apksigner" sign --ks debug.keystore --ks-pass pass:android --key-pass pass:android \
  --out build/CityDrive-KH.apk build/aligned.apk
"$BT/apksigner" verify --print-certs build/CityDrive-KH.apk | head -4
ls -lh build/CityDrive-KH.apk
echo "APK: $(pwd)/build/CityDrive-KH.apk"
