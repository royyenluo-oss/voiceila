# Voiceila 生产部署（Ubuntu 4C8G 单机）

> 日常巡检、启停、备份、排障见 **[docs/运维指导手册.md](docs/运维指导手册.md)**。  
> **Nginx 迁到本机（停用 Windows 网关）：** [docs/DNS迁移-单机部署.md](docs/DNS迁移-单机部署.md)

## 架构

```
用户 HTTPS → Nginx → Next.js (127.0.0.1:3000, PM2 单实例)
                      ↘ PostgreSQL (127.0.0.1:5432)
```

不部署 Paddle OCR；吊牌识别使用系统设置中的**腾讯云/百度/阿里**等云 OCR + 通义千问。

## 环境变量（`.env.local`）

```env
DATABASE_URL=postgresql://voiceila_app:***@127.0.0.1:5432/voiceila
NODE_ENV=production

# 会话签名（必填，随机 32+ 字符）
VOICEILA_SESSION_SECRET=your-random-secret-here

# 登录与安全
NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=0
VOICEILA_ALLOW_DEV_LOGIN=0
VOICEILA_SMS_DEBUG=0
NEXT_PUBLIC_WECHAT_LOGIN_ENABLED=1

# Phase 0 安全配置
# Redis（付费 AI 限流必须；生产缺失 REDIS_URL 时付费服务返回 503）
REDIS_URL=redis://127.0.0.1:6379
# AI 出站白名单（逗号分隔，代码默认含百度/阿里/豆包/DeepSeek/腾讯云主机）
VOICEILA_AI_ALLOWED_HOSTS=
# 支付宝网关白名单（逗号分隔，默认含 openapi.alipay.com）
VOICEILA_ALIPAY_ALLOWED_HOSTS=
# 上传限制：商品图 8MB / 员工照片 5MB / OCR 10MB / 搬家 4文件20MB（代码内固定）
# Nginx 默认 body 1MB；上传路由覆盖为 20MB

# 微信开放平台
WECHAT_OPEN_APP_ID=wx...
WECHAT_OPEN_APP_SECRET=...
WECHAT_OPEN_REDIRECT_URI=https://你的域名/api/auth/wechat/callback

# 通义千问（入库 OCR 结构化）
ALI_DASHSCOPE_API_KEY=sk-...

# 可选：连接池
PG_POOL_MAX=8

# 可选：监听地址（默认 0.0.0.0，供同 VPC 的 Windows Nginx 反代；仅本机则 127.0.0.1）
# VOICEILA_BIND_HOST=0.0.0.0
```

## 安装 PostgreSQL 客户端（迁移需要 `psql`）

服务器若只装了数据库服务、未装客户端，需：

```bash
sudo apt install -y postgresql-client
psql --version
```

## 安装 Node.js（首次必做）

SSH 登录服务器后，系统默认可能没有 `node` 命令：

```bash
chmod +x scripts/setup-node-ubuntu.sh scripts/deploy-production.sh
./scripts/setup-node-ubuntu.sh   # 需 sudo，安装 Node 20 LTS
node -v   # 应显示 v20.x
```

或使用 nvm（无需改系统包）：

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 20
nvm use 20
```

## PM2（无需全局安装）

不要用 `npm i -g pm2`（会报 `EACCES`）。PM2 已作为项目 **devDependency**，`npm ci` 后会出现在 `node_modules/.bin/pm2`。

```bash
./scripts/deploy-production.sh   # 自动用本地 pm2 启动/重载

# 或手动
npm run pm2:start
npm run pm2:status
npm run pm2:logs
```

若坚持全局安装，任选其一：

```bash
sudo npm i -g pm2
# 或配置用户目录（无需 sudo）：
mkdir -p ~/.local
npm config set prefix ~/.local
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
npm i -g pm2
```

## 一键发布

```bash
./scripts/deploy-production.sh
```

## Nginx 示例片段

```nginx
server {
    listen 443 ssl http2;
    server_name www.example.com;

    client_max_body_size 20m;
    proxy_read_timeout 180s;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /uploads/ {
        alias /path/to/voiceila/public/uploads/;
    }
}
```

## 日志清理（cron）

运营审计与外部 API 调用日志保留 30 天，需每日清理（勿在每次写入时删表）：

```bash
# 建议 crontab: 0 3 * * *
cd /path/to/voiceila && npm run cleanup:platform-logs
```

结账/退货/作废/微信收款失败会写入 `platform_audit_logs`（category=merchant），可在管理后台 **运营日志** 查看。

## 备份

```bash
pg_dump -Fc voiceila > backup/voiceila_$(date +%F).dump
tar czf backup/uploads_$(date +%F).tar.gz public/uploads
```

## 本次发布已做的生产优化

- `/api/db/execute` 租户隔离（按 owner/store/merchant 强制过滤）
- 移除 `admin_demo_session` 数据库旁路
- PostgreSQL 连接池超时与 `PG_POOL_MAX`
- `next.config` 压缩与安全响应头
- Middleware 子路由前缀保护
- 库存/会员列表分页（每页 100）
- 微信轮询 2s、Tesseract 按需加载
- Session 上下文单例，减少重复请求
