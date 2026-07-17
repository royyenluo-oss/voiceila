const { BASE_URL } = require("./config");

/**
 * 封装 wx.request，自动拼接 BASE_URL，Cookie 由微信托管（与 web-view 共享）。
 */
function request({ url, method = "GET", data, header }) {
  const fullUrl = url.startsWith("http") ? url : `${BASE_URL}${url}`;
  return new Promise((resolve, reject) => {
    wx.request({
      url: fullUrl,
      method,
      data,
      header: {
        "Content-Type": "application/json",
        ...header,
      },
      success(res) {
        const body = res.data;
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(body);
          return;
        }
        const msg =
          (body && (body.error || body.message)) ||
          `请求失败（${res.statusCode}）`;
        reject(new Error(msg));
      },
      fail(err) {
        reject(new Error(err.errMsg || "网络错误"));
      },
    });
  });
}

function getSession() {
  return request({ url: "/api/auth/session" });
}

function mpLogin(code) {
  return request({
    url: "/api/auth/wechat/mp-login",
    method: "POST",
    data: { code },
  });
}

function mpBindPhone(phoneCode) {
  return request({
    url: "/api/auth/wechat/mp-phone",
    method: "POST",
    data: { phoneCode },
  });
}

function bindPhoneStatus() {
  return request({ url: "/api/auth/bind-phone/status" });
}

module.exports = {
  request,
  getSession,
  mpLogin,
  mpBindPhone,
  bindPhoneStatus,
};
