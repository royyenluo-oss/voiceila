#!/usr/bin/env bash
# 在本机 Ubuntu 安装 Nginx 并部署 Voiceila 反代（单机，替代 Windows 网关）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF_SRC="$ROOT/deploy/nginx/voiceila.conf"
SITE_NAME="voiceila"
SITE_AVAILABLE="/etc/nginx/sites-available/$SITE_NAME"
SITE_ENABLED="/etc/nginx/sites-enabled/$SITE_NAME"

if [ "$(id -u)" -ne 0 ]; then
  echo "请使用 sudo 运行: sudo $ROOT/scripts/setup-nginx-ubuntu.sh"
  exit 1
fi

echo "==> 安装 Nginx"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y nginx

echo "==> 停用默认站点"
rm -f /etc/nginx/sites-enabled/default

echo "==> 部署站点配置"
mkdir -p /var/www/certbot
cp "$CONF_SRC" "$SITE_AVAILABLE"
ln -sf "$SITE_AVAILABLE" "$SITE_ENABLED"

# 若尚无证书，先用仅 HTTP 的临时配置申请 certbot
if [ ! -f /etc/letsencrypt/live/www.zhihongxuan.com/fullchain.pem ]; then
  echo "==> 尚未检测到 SSL 证书，写入临时 HTTP 配置（用于 certbot）"
  cat > "$SITE_AVAILABLE" <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name www.zhihongxuan.com zhihongxuan.com www.voiceila.com voiceila.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        client_max_body_size 20m;
        proxy_read_timeout 180s;
    }
}
EOF
  nginx -t
  systemctl enable nginx
  systemctl reload nginx
  PUBLIC_IP=$(curl -s --connect-timeout 3 ifconfig.me || true)
  echo ""
  echo "┌──────────────────────────────────────────────────────────────┐"
  echo "│ 请先在 DNSPod 把以下记录指向本机公网 IP（当前约: ${PUBLIC_IP:-未知}） │"
  echo "│   www.zhihongxuan.com  A                                     │"
  echo "│   zhihongxuan.com      A                                     │"
  echo "│   www.voiceila.com     A  （可选）                            │"
  echo "│   voiceila.com         A  （可选）                            │"
  echo "└──────────────────────────────────────────────────────────────┘"
  echo ""
  echo "DNS 生效后执行："
  echo "  sudo apt install -y certbot python3-certbot-nginx"
  echo "  sudo certbot --nginx -d www.zhihongxuan.com -d zhihongxuan.com -d www.voiceila.com -d voiceila.com"
  echo "  sudo cp $CONF_SRC $SITE_AVAILABLE && sudo nginx -t && sudo systemctl reload nginx"
  exit 0
fi

echo "==> 已有证书，启用完整 HTTPS 配置"
cp "$CONF_SRC" "$SITE_AVAILABLE"
nginx -t
systemctl enable nginx
systemctl reload nginx
echo "==> Nginx 已就绪"
