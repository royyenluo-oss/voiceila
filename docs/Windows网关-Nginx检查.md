# Windows 网关机 · Nginx 检查速查

适用：`devuser1@10.206.0.7`、`C:\Users\inventory-system-1`、Nginx 在 `C:\nginx`。

---

## 1. 不要用 Linux 命令

| Linux（Ubuntu 应用机） | Windows（网关） |
|------------------------|-----------------|
| `sudo systemctl status nginx` | `tasklist \| findstr nginx` |
| `sudo nginx -t` | `C:\nginx\nginx.exe -t` |
| `sudo nginx -T \| grep proxy_pass` | 见下文 |

---

## 2. 查看 proxy_pass（CMD）

```bat
cd /d C:\nginx
nginx.exe -t
nginx.exe -T 2>nul | findstr /i "proxy_pass"
```

## 3. 查看 proxy_pass（PowerShell）

```powershell
Set-Location C:\nginx
.\nginx.exe -t
.\nginx.exe -T 2>$null | Select-String -Pattern "proxy_pass|server_name|listen"
```

## 4. 应指向 Linux 应用机（勿用 localhost）

你当前若是：

```nginx
proxy_pass http://localhost:3000;
```

表示 Nginx 只访问 **本机 Windows** 上的 3000，不会转到 Ubuntu。

请改为 Ubuntu 内网 IP（示例 `10.206.0.2`，以 `hostname -I` 为准）：

```nginx
proxy_pass http://10.206.0.2:3000;
```

**Linux 侧必须先监听内网**（否则 Windows 上 `curl` 会 Connection refused）：

```bash
# Ubuntu 上应看到 0.0.0.0:3000，而不是仅 127.0.0.1:3000
ss -tlnp | grep 3000

cd ~/voiceila
# 默认已改为 0.0.0.0；若需仅本机可设 VOICEILA_BIND_HOST=127.0.0.1
./node_modules/.bin/pm2 reload ecosystem.config.cjs --update-env
```

在 Windows 上测试：

```bat
curl http://10.206.0.2:3000/login
```

应返回 HTML 且 HTTP 200。若仍失败，在 Ubuntu 检查防火墙：

```bash
sudo ufw status
# 仅允许网关访问 3000 示例：
# sudo ufw allow from 10.206.0.7 to any port 3000 proto tcp
```

## 5. 改配置后

```bat
cd /d C:\nginx
nginx.exe -t
nginx.exe -s reload
```

## 6. 架构关系

```
用户 → https://www.zhihongxuan.com
         → Windows (C:\nginx) :443
         → http://10.206.0.2:3000 (Ubuntu PM2 voiceila)
         → PostgreSQL :5432
```

Linux 应用机运维见 [运维指导手册.md](./运维指导手册.md)。
