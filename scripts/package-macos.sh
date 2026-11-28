#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
server="$(cd "$1" && pwd)"
destination="$2"
[[ "$(uname -s)-$(uname -m)" == Darwin-arm64 ]]

app="$destination/Archi Sirius.app"
bundle="$app/Contents"
resources="$bundle/Resources"
mkdir -p "$bundle/MacOS" "$resources/postgres"
cp "$root/mac/Info.plist" "$bundle/"
cp "$root/mac/server.sh" "$resources/"
cp -R "$server" "$resources/server"
"$JAVA_HOME/bin/jlink" --module-path "$JAVA_HOME/jmods" --add-modules ALL-MODULE-PATH \
  --strip-debug --no-header-files --no-man-pages --output "$resources/java"

pg_name=embedded-postgres-binaries-darwin-arm64v8
pg_version=17.11.0
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/ArchiSirius.iconset"
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    suffix=""; [[ "$scale" == 1 ]] || suffix="@2x"
    sips -z "$((size * scale))" "$((size * scale))" "$root/mac/artwork/layers.png" --out "$tmp/ArchiSirius.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$tmp/ArchiSirius.iconset" -o "$resources/ArchiSirius.icns"
curl --fail --silent --show-error --location --retry 3 \
  "https://repo.maven.apache.org/maven2/io/zonky/test/postgres/$pg_name/$pg_version/$pg_name-$pg_version.jar" \
  -o "$tmp/postgres.jar"
echo 'a1c2786acb0c398f9b2d76806fc52f5dc8b222cbc8e9383a9b9702084daaf3a5  postgres.jar' > "$tmp/checksum"
(cd "$tmp" && shasum -a 256 -c checksum)
unzip -p "$tmp/postgres.jar" postgres-darwin-arm_64.txz | tar -xJ -C "$resources/postgres"

swiftc -O -target arm64-apple-macos14.0 "$root/mac/main.swift" -o "$bundle/MacOS/ArchiSirius"
cp "$root/THIRD_PARTY.md" "$resources/"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
file "$bundle/MacOS/ArchiSirius" "$resources/postgres/bin/postgres" "$resources/java/bin/java"
ditto -c -k --sequesterRsrc --keepParent "$app" "$destination/Archi-Sirius-macOS-arm64.zip"
