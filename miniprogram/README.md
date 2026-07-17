# 智弘选科技 · 微信小程序壳

WebView + 原生桥方案：业务在 `https://www.zhihongxuan.com` H5，小程序只负责登录、绑手机、语音桥。

## 导入

1. 微信开发者工具 → 导入 → 选本目录 `miniprogram/`
2. AppID：`wx8ff99a9ae555f3e2`
3. 详见仓库 `docs/MINIPROGRAM-SETUP.md`

## 目录

```
pages/index/        启动检查
pages/login/        wx.login 原生登录
pages/bind-phone/   getPhoneNumber 绑手机
pages/home/         web-view 加载 H5
pages/voice-record/ 语音桥（第 2 期占位）
utils/config.js     H5 域名配置
utils/request.js    API 请求
```

## 修改 H5 域名

编辑 `utils/config.js` 中的 `BASE_URL`（须与小程序业务域名一致）。

## 发布

- 改 H5：部署服务器即可，**无需**重发小程序
- 改壳（登录页、Tab、语音桥）：开发者工具上传 → 公众平台提审
