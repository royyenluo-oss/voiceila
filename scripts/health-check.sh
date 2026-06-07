#!/usr/bin/env bash
# Voiceila 服务健康检查（可在 cron 或手工执行）
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FAIL=0
ok() { echo "[OK]   $*"; }
warn() { echo "[WARN] $*"; FAIL=1; }
bad() { echo "[FAIL] $*"; FAIL=1; }

echo "=== Voiceila health-check $(date -Iseconds) ==="

if [ -x "$ROOT/node_modules/.bin/pm2" ]; then
  if "$ROOT/node_modules/.bin/pm2" describe voiceila >/dev/null 2>&1; then
    STATUS=$("$ROOT/node_modules/.bin/pm2" jlist 2>/dev/null | grep -o '"status":"[^"]*"' | head -1 || true)
    if echo "$STATUS" | grep -q online; then ok "PM2 voiceila online"; else bad "PM2 voiceila not online ($STATUS)"; fi
  else
    bad "PM2 process voiceila not registered"
  fi
else
  warn "PM2 binary missing (run npm ci)"
fi

if ss -tln | grep -q ':3000'; then ok "Port 3000 listening"; else bad "Port 3000 not listening"; fi
if ss -tln | grep -q ':5432'; then ok "Port 5432 (PostgreSQL) listening"; else bad "Port 5432 not listening"; fi

if systemctl is-active --quiet postgresql 2>/dev/null; then ok "postgresql systemd active"; else warn "postgresql systemd not active (DB port may still run)"; fi

if pgrep -x nginx >/dev/null 2>&1 || systemctl is-active --quiet nginx 2>/dev/null; then
  ok "Nginx on this host"
elif ss -tln | grep -qE ':(80|443)\s'; then
  ok "Something listens on 80/443 on this host"
else
  warn "No nginx/80/443 on this host (OK if HTTPS terminates on another gateway VM)"
fi
VM_IP=$(curl -s --connect-timeout 3 ifconfig.me 2>/dev/null || true)
DNS_IP=$(getent hosts www.zhihongxuan.com 2>/dev/null | awk '{print $1}' | head -1)
if [ -n "$VM_IP" ] && [ -n "$DNS_IP" ] && [ "$VM_IP" != "$DNS_IP" ]; then
  warn "DNS www ($DNS_IP) != this host public IP ($VM_IP) — Nginx likely on gateway"
fi

CODE=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 5 http://127.0.0.1:3000/login || echo "000")
if [ "$CODE" = "200" ]; then ok "Local http://127.0.0.1:3000/login → $CODE"; else bad "Local /login → $CODE"; fi

HEALTH=$(curl -s --connect-timeout 5 http://127.0.0.1:3000/api/health || echo "")
if echo "$HEALTH" | grep -q '"ok":true'; then ok "Local /api/health → db up"; else warn "Local /api/health failed: $HEALTH"; fi

if node "$ROOT/scripts/verify-admin-session-token.mjs" >/dev/null 2>&1; then
  ok "Admin session token (Web Crypto HMAC)"
else
  warn "Admin session token verify failed (run: npm run verify:admin-session)"
fi

PUBLIC_CODE=$(curl -s -o /dev/null -w "%{http_code}" --connect-timeout 8 https://www.zhihongxuan.com/login || echo "000")
if [ "$PUBLIC_CODE" = "200" ]; then ok "Public https://www.zhihongxuan.com/login → $PUBLIC_CODE"; else warn "Public /login → $PUBLIC_CODE"; fi

echo "=== done (exit $FAIL) ==="
exit "$FAIL"
