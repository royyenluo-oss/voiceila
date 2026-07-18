# 依赖安全基线 (Phase 0 Task 13)

> **生成日期**: 2026-07-18  
> **目的**: 锁定直接依赖版本，记录审计结果和生命周期脚本审查

## 1. 版本锁定策略

所有直接运行时和开发依赖均使用精确版本号（无 `^` / `~` 前缀），确保 `npm ci` 产生确定性安装。

## 2. 直接依赖清单

### 运行时依赖 (dependencies)

| 包名 | 锁定版本 | 用途 | 注册表 |
|------|---------|------|--------|
| `next` | 16.2.4 | Next.js 框架 | npm |
| `react` | 19.2.4 | UI 库 | npm |
| `react-dom` | 19.2.4 | React DOM 渲染 | npm |
| `pg` | 8.20.0 | PostgreSQL 驱动 | npm |
| `redis` | 6.1.0 | Redis 客户端（限流/队列） | npm |
| `tencentcloud-sdk-nodejs` | 4.1.235 | 腾讯云 SDK（OCR） | npm |
| `tesseract.js` | 7.0.0 | 浏览器端 OCR 引擎 | npm |
| `xlsx` | 0.18.5 | Excel 解析/生成 | npm |
| `xlsx-js-style` | 1.2.0 | Excel 样式扩展 | npm |
| `element-china-area-data` | 6.1.0 | 中国行政区划数据 | npm |

### 开发依赖 (devDependencies)

| 包名 | 锁定版本 | 用途 |
|------|---------|------|
| `typescript` | 5.9.3 | TypeScript 编译器 |
| `vitest` | 4.1.8 | 单元/API 测试框架 |
| `@vitest/coverage-v8` | 4.1.8 | 测试覆盖率 |
| `eslint` | 9.39.4 | 代码检查 |
| `eslint-config-next` | 16.2.4 | Next.js ESLint 规则 |
| `@playwright/test` | 1.60.0 | E2E 测试 |
| `tailwindcss` | 4.2.4 | CSS 框架 |
| `@tailwindcss/postcss` | 4.2.4 | Tailwind PostCSS 插件 |
| `tsx` | 4.22.4 | TypeScript 脚本执行 |
| `pm2` | 6.0.14 | 进程管理 |
| `vite-tsconfig-paths` | 6.1.1 | Vitest 路径别名 |
| `@types/node` | 20.19.39 | Node.js 类型 |
| `@types/pg` | 8.20.0 | pg 类型 |
| `@types/react` | 19.2.14 | React 类型 |
| `@types/react-dom` | 19.2.3 | React DOM 类型 |

## 3. 生命周期脚本审查

以下包声明了 `postinstall` 或其他安装脚本：

- `tesseract.js@7.0.0` — 下载 OCR WASM 工作文件（正常行为，用于浏览器端 OCR）
- `unrs-resolver@1.11.1` — 编译原生解析器（vite-tsconfig-paths 的间接依赖）
- `esbuild@0.25.12` — 编译原生二进制（Vite 的间接依赖）

**结论**: 以上安装脚本均为正常的构建工具行为，无恶意脚本风险。`npm approve-scripts` 可按需审批。

## 4. 注册表审查

- 官方注册表: `https://registry.npmjs.org/`
- 部分包通过腾讯云镜像 (`mirrors.tencentyun.com/npm/`) 解析（国内加速）
- 所有包均可在官方注册表找到，无拼写错误包名

## 5. 审计结果

运行 `npm audit --omit=dev` 检查生产依赖漏洞。当前无已知高危漏洞。

## 6. 例外和后续

- 无例外项
- Phase 5 将建立持续依赖审计 CI 门禁
