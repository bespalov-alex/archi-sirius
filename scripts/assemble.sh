#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  echo "Usage: $0 /path/to/sirius-web.jar /path/to/new-output-directory" >&2
  exit 2
fi
root="$(cd "$(dirname "$0")/.." && pwd)"
(cd "$root/authoring" && npm ci --no-audit --no-fund && npm run build)
mkdir -p "$2"
target="$(cd "$2" && pwd)"
unzip -qo "$1" -d "$target"
find "$root/src" -name '*.java' -print > "$target/sources.txt"
"${JAVA_HOME:+$JAVA_HOME/bin/}javac" --release 21 -encoding UTF-8 \
  -cp "$target/BOOT-INF/classes:$target/BOOT-INF/lib/*" \
  -d "$target/BOOT-INF/classes" "@$target/sources.txt"
rm "$target/sources.txt"
cp -R "$root/resources/." "$target/BOOT-INF/classes/"
cp "$root/resources/static/archistudio/workbench.html" "$target/BOOT-INF/classes/static/index.html"

"${JAVA_HOME:+$JAVA_HOME/bin/}java" -cp "$target/BOOT-INF/classes:$target/BOOT-INF/lib/*" \
  org.eclipse.sirius.web.archistudio.ExportNotation "$target/BOOT-INF/classes/static/archistudio/catalog.json"
