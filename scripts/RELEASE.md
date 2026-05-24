# 一键发布（本地 Windows）

改完代码后**不必再手动** `psql`、清缓存、`npm run build`、开 Paddle 窗口。

## 推荐方式

| 方式 | 命令 |
|------|------|
| 双击 | `C:\start.bat` |
| 项目目录 | `npm run release` |
| 仅数据库 | `npm run db:migrate` |
| 仅冒烟（服务已开） | `npm run release:smoke` |

## 自动做了什么

1. **数据库**：按 `postgres/migrations.manifest.json` 顺序执行未跑过的 SQL，记录在 `schema_migrations` 表；已有老库会自动标记历史脚本，不重复执行。
2. **构建**：删除 `.next` 缓存 → `npm run build`。
3. **启动**：释放 8000/3000 端口 → 新开两个 CMD（Paddle OCR + `next start`）→ 尝试启动/重载 `C:\nginx`。
4. **验证**：等待就绪后用根目录 `123456.jpg` 调 Paddle OCR，并检查 `/login` 页面。

## 环境要求

- `.env.local` 含 `DATABASE_URL`
- 本机已装 PostgreSQL（`psql` 在 PATH 或默认路径 `C:\Program Files\PostgreSQL\*\bin\psql.exe`）
- Python 依赖已装：`npm run ocr:install`（首次）

## 可选参数（PowerShell）

```powershell
cd C:\Users\inventory-system-1
powershell -File scripts\release.ps1 -SkipStart      # 只迁移+构建，不重启服务
powershell -File scripts\release.ps1 -SkipBuild       # 只迁移+重启+冒烟
powershell -File scripts\release.ps1 -SkipSmoke       # 不跑冒烟
powershell -File scripts\release.ps1 -NoCacheClean    # 不删 .next
```

## 新增 SQL 迁移

1. 把文件放到 `postgres/你的迁移.sql`
2. 在 `postgres/migrations.manifest.json` 的 `migrations` 数组**末尾**追加文件名
3. 再执行 `npm run release`
