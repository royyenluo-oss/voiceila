#!/usr/bin/env bash
# Voiceila 生产发布（Ubuntu 单机）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# 加载 nvm / fnm（若已安装）
setup_node_path() {
  export PATH="/usr/local/bin:/usr/bin:$PATH"
  if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    # shellcheck source=/dev/null
    . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  fi
  if command -v fnm >/dev/null 2>&1; then
    eval "$(fnm env)"
  fi
}

require_node() {
  setup_node_path
  if ! command -v node >/dev/null 2>&1; then
    echo "==> 未找到 Node.js"
    echo "    请先安装 Node.js 20+，任选其一："
    echo "      ./scripts/setup-node-ubuntu.sh    # 推荐：NodeSource 安装到系统"
    echo "      curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash"
    echo "      然后: nvm install 20 && nvm use 20"
    exit 1
  fi
  if ! command -v npm >/dev/null 2>&1; then
    echo "==> 已找到 node（$(node -v)）但未找到 npm，请重新安装 Node.js 完整包"
    exit 1
  fi
  NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
  if [ "$NODE_MAJOR" -lt 20 ]; then
    echo "==> 需要 Node.js 20+，当前: $(node -v)"
    exit 1
  fi
  echo "==> Node $(node -v) | npm $(npm -v)"
}

echo "==> 检查环境"
require_node
test -f .env.local || { echo "缺少 .env.local（含 DATABASE_URL 等）"; exit 1; }
if ! command -v psql >/dev/null 2>&1; then
  echo "未找到 psql（数据库迁移需要）。请执行："
  echo "  sudo apt install -y postgresql-client"
  exit 1
fi

echo "==> 安装依赖"
npm ci

echo "==> 数据库迁移"
npm run db:migrate

echo "==> 构建"
export NODE_ENV=production
npm run build

echo "==> 重启 PM2（项目内 devDependency，无需 npm i -g）"
PM2_BIN="$ROOT/node_modules/.bin/pm2"
if [ ! -x "$PM2_BIN" ]; then
  echo "未找到 $PM2_BIN，请确认 npm ci 已成功"
  exit 1
fi
if "$PM2_BIN" describe voiceila >/dev/null 2>&1; then
  "$PM2_BIN" reload ecosystem.config.cjs --update-env
else
  "$PM2_BIN" start ecosystem.config.cjs
fi
"$PM2_BIN" save
echo "PM2 状态："
"$PM2_BIN" status voiceila
echo ""
echo "常用命令（均在项目目录执行）："
echo "  npm run pm2:status"
echo "  npm run pm2:logs"
echo "  ./node_modules/.bin/pm2 restart voiceila"

echo "==> 完成。请确认 Nginx 反代到 127.0.0.1:3000"
