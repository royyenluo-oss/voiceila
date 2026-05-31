# 本次发布 · 上传服务器清单

> 更新登录页：微信二维码居中（组件内联样式）、页脚 ICP、去掉生产环境微信开发提示。  
> 上传后请在项目目录执行：`npm ci && npm run build && pm2 restart <进程名>`（按你服务器实际命令）。

## 必传文件（仅改登录相关）


| 路径                                     | 说明                              |
| -------------------------------------- | ------------------------------- |
| `**components/login/LoginScreen.tsx**` | 登录页主体：二维码框内联样式、ICP 页脚、删除微信开发提示  |
| `app/login/page.tsx`                   | 登录路由（若未改过可跳过；当前仅引用 LoginScreen） |


## 可选（若你本地也删了全局样式）


| 路径                | 说明                        |
| ----------------- | ------------------------- |
| `app/globals.css` | 已移除无效的 `.wechat-box` 全局样式 |


## 不必为本次重传

- `scripts/`、`tsconfig.tsbuildinfo`
- `node_modules/`、`.next/`（服务器上 build 生成）
- `.env.local`（服务器保留原有环境变量，勿覆盖）

## 服务器环境变量（生产微信扫码）

```env
WECHAT_OPEN_APP_ID=wx...
WECHAT_OPEN_APP_SECRET=...
WECHAT_OPEN_REDIRECT_URI=https://www.你的域名/api/auth/wechat/callback
NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=0
```

## 验证

1. 打开 `https://www.你的域名/login`
2. 微信扫码 Tab → 勾选协议 → 二维码在 280×280 框内居中
3. 页面最底部可见：`©2009-现在 zhihongxuan.com 版权所有 沪ICP备2026020917号`
4. 无「授权回调域」「localhost」等黄色/灰色开发说明

