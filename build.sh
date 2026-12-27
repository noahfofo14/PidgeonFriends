#!/usr/bin/env bash
# Compila PidgeonFriends.apk con i soli pacchetti di Ubuntu, senza Gradle né Android Studio:
#   sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk-headless
# Uso: CHIAVE=percorso.keystore CHIAVE_PASS=password VERSIONE=1 ./build.sh
set -euo pipefail
cd "$(dirname "$0")"
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
V=${VERSIONE:-1}
rm -rf build && mkdir -p build/gen build/classes build/apk/assets
aapt package -f -M app/AndroidManifest.xml -S app/res -I "$SDK" -J build/gen -F build/base.apk -0 arsc \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "$V" --version-name "1.$V"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$SDK" -encoding UTF-8 -d build/classes build/gen/R.java app/java/app/pidgeonfriends/*.java
dalvik-exchange --dex --min-sdk-version=26 --output=build/apk/classes.dex build/classes
cp -r app/www build/apk/assets/www
cp build/base.apk build/u.apk
(cd build/apk && zip -q -r -9 -X ../u.apk classes.dex assets)
zipalign -f -p 4 build/u.apk build/a.apk
apksigner sign --ks "$CHIAVE" --ks-pass env:CHIAVE_PASS --out build/PidgeonFriends.apk build/a.apk
apksigner verify --min-sdk-version 26 build/PidgeonFriends.apk
ls -l build/PidgeonFriends.apk
