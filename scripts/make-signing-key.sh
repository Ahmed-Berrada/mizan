#!/usr/bin/env bash
# One-time: create the Android release signing key in ~/.config/mizan (never in the repo).
# Losing this key means future APKs can't update the installed app; back it up.
set -euo pipefail
DIR="$HOME/.config/mizan"
[[ -f "$DIR/release.keystore" ]] && { echo "key already exists in $DIR" >&2; exit 1; }
install -d -m 700 "$DIR"
PASS=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)
JAVA_HOME="${JAVA_HOME:-$(ls -d "$HOME"/.local/share/jdk/jdk-17* | head -1)}"
"$JAVA_HOME/bin/keytool" -genkeypair -v -storetype PKCS12 -keystore "$DIR/release.keystore" \
  -alias mizan -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" -dname "CN=Mizan, O=Personal, C=FR" >/dev/null
cat > "$DIR/signing.env" <<ENV
MIZAN_STORE_FILE=$DIR/release.keystore
MIZAN_STORE_PASSWORD=$PASS
MIZAN_KEY_ALIAS=mizan
MIZAN_KEY_PASSWORD=$PASS
ENV
chmod 600 "$DIR/release.keystore" "$DIR/signing.env"
echo "created $DIR/release.keystore and $DIR/signing.env"
