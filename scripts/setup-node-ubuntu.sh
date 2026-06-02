#!/usr/bin/env bash
# 在 Ubuntu 上安装 Node.js 20 LTS（需 sudo）
set -euo pipefail

if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
  if [ "$NODE_MAJOR" -ge 20 ]; then
    echo "已安装 Node.js $(node -v)，无需重复安装"
    exit 0
  fi
  echo "当前 Node $(node -v) 版本过低，将继续安装 Node 20…"
fi

if ! command -v curl >/dev/null; then
  echo "请先安装 curl: sudo apt-get update && sudo apt-get install -y curl"
  exit 1
fi

echo "==> 添加 NodeSource 20.x 源并安装 nodejs…"
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

echo "==> 验证"
node -v
npm -v

echo "==> 可选：安装 PM2"
echo "    npm i -g pm2"
echo "==> 然后执行: ./scripts/deploy-production.sh"
