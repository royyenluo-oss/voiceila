# 微信支付证书目录

敏感文件 **不要提交 Git**（`.gitignore` 已忽略 `*.pem` 与本目录下证书内容）。

## 目录说明

| 目录 | 用途 | 这期 |
|------|------|------|
| `platform/` | Voicela **平台**商户号（向商户卖套餐：Native + JSAPI） | 必填 |
| `stores/{门店UUID}/` | **各门店**独立证书（商户后台上传，按门店 ID 分目录） | 每店一套 |

## 每个目录里放什么

从 [微信支付商户平台](https://pay.weixin.qq.com) → **账户中心 → API 安全 → 申请 API 证书** 下载后：

| 文件名 | 说明 |
|--------|------|
| `apiclient_key.pem` | **商户私钥**，签名必用 |
| `apiclient_cert.pem` | 商户证书（可选备份；序列号可从证书读取） |

**门店证书**：请在商户后台 **设置 → 支付** 中按门店上传，系统自动保存到：

```
certs/wechat/stores/{门店UUID}/
  apiclient_key.pem
  apiclient_cert.pem
```

**平台证书**（手动放置）：

```
certs/wechat/platform/
  apiclient_key.pem
  apiclient_cert.pem
```

## 不要放进此目录的

| 内容 | 放哪里 |
|------|--------|
| **API v3 密钥**（32 位） | Admin / 店铺设置表单，或 `.env.local`（见下） |
| **商户号 mch_id** | Admin / 店铺设置，或环境变量 |
| **AppID** | Admin / 店铺设置，或环境变量 |

## 环境变量（开发联调，可选）

支付模块接入后可在项目根 `.env.local` 增加（勿提交）：

```bash
# 平台（Voicela 收套餐费）
WECHAT_PAY_PLATFORM_MCH_ID=
WECHAT_PAY_PLATFORM_APP_ID=
WECHAT_PAY_PLATFORM_APIV3_KEY=
WECHAT_PAY_PLATFORM_KEY_PATH=certs/wechat/platform/apiclient_key.pem
WECHAT_PAY_PLATFORM_CERT_PATH=certs/wechat/platform/apiclient_cert.pem

# 店铺默认证书路径（单店测试；多店在商户后台上传）
WECHAT_PAY_STORE_KEY_PATH=certs/wechat/stores/{storeId}/apiclient_key.pem
WECHAT_PAY_STORE_CERT_PATH=certs/wechat/stores/{storeId}/apiclient_cert.pem
```

路径均相对于项目根目录 `/home/ubuntu/voiceila`。

## 权限建议（Linux 生产机）

```bash
chmod 600 certs/wechat/platform/apiclient_key.pem
chmod 600 certs/wechat/store/apiclient_key.pem
chown -R 运行 Node 的用户:组 certs/wechat/
```
