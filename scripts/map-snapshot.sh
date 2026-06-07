#!/usr/bin/env bash
# 将 map/system-function-map.xml 复制为与 version 属性匹配的快照
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/map/system-function-map.xml"
if [ ! -f "$SRC" ]; then
  echo "缺少 $SRC" >&2
  exit 1
fi
VER=$(grep -oP '(?<=version=")V[0-9]+\.[0-9]+(?=")' "$SRC" | head -1)
if [ -z "$VER" ]; then
  echo "无法从 XML 解析 version" >&2
  exit 1
fi
DEST="$ROOT/map/snapshots/${VER}-system-function-map.xml"
mkdir -p "$ROOT/map/snapshots"
cp "$SRC" "$DEST"
echo "快照已写入: map/snapshots/${VER}-system-function-map.xml"
