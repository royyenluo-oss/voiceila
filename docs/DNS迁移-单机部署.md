# DNS 迁移 · Nginx 迁到 Ubuntu 单机

> Windows 网关（`10.206.0.7` / `C:\nginx`）**暂停使用**。  
> 本机 Ubuntu 公网 IP 以 `curl -s ifconfig.me` 为准（示例：**175.27.241.245**）。

---

## 1. DNSPod 解析（截图里两个域名）

登录 DNSPod → 对应域名 → **解析**，新增或修改 **A 记录**：

| 主机记录 | 记录类型 | 记录值 | 说明 |
|----------|----------|--------|------|
| `www` | A | `175.27.241.245` | 主站（改成你的 Ubuntu 公网 IP） |
| `@` | A | `175.27.241.245` | 根域 `zhihongxuan.com` |
| `www` | A | `175.27.241.245` | `voiceila.com` 若也要指向同一应用 |
| `@` | A | `175.27.241.245` | `voiceila.com` 根域 |

**改之前**若仍指向 `119.45.234.51`（旧 Windows/网关），用户会访问旧机器。

验证：

```bash
getent hosts www.zhihongxuan.com
# 应显示 Ubuntu 公网 IP，不再是 119.45.234.51
```

---

## 2. Ubuntu 上安装 Nginx

```bash
cd ~/voiceila
chmod +x scripts/setup-nginx-ubuntu.sh
sudo ./scripts/setup-nginx-ubuntu.sh
```

确保应用已运行：

```bash
./node_modules/.bin/pm2 status
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/login
```

`.env.local` 建议：

```env
VOICEILA_BIND_HOST=127.0.0.1
WECHAT_OPEN_REDIRECT_URI=https://www.zhihongxuan.com/api/auth/wechat/callback
```

```bash
./node_modules/.bin/pm2 reload ecosystem.config.cjs --update-env
```

---

## 3. 申请 HTTPS 证书（DNS 生效后）

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx \
  -d www.zhihongxuan.com \
  -d zhihongxuan.com \
  -d www.voiceila.com \
  -d voiceila.com

# 恢复完整配置（含 HTTP→HTTPS 跳转）
sudo cp ~/voiceila/deploy/nginx/voiceila.conf /etc/nginx/sites-available/voiceila
sudo nginx -t && sudo systemctl reload nginx
```

---

## 4. 腾讯云安全组

| 端口 | 策略 |
|------|------|
| 80 | 对公网开放（certbot + 跳转） |
| 443 | 对公网开放 |
| 3000 | **不要**对公网开放 |
| 5432 | **不要**对公网开放 |

---

## 5. Windows 服务器

- 可关闭 `C:\nginx` 或保留不动（DNS 改走后用户不会再到该机）。
- 无需再改 `proxy_pass localhost:3000`。

---

## 6. 验收

```bash
curl -sI https://www.zhihongxuan.com/login | head -5
./scripts/health-check.sh
```

浏览器：登录、微信扫码、库存列表。
