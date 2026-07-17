const { mpBindPhone, bindPhoneStatus } = require("../../utils/request");

Page({
  data: {
    loading: false,
    checking: true,
    error: "",
  },

  onLoad() {
    this.checkStatus();
  },

  async checkStatus() {
    try {
      const j = await bindPhoneStatus();
      if (j.bound || !j.requireBind) {
        wx.redirectTo({
          url: `/pages/home/home?path=${encodeURIComponent("/login/mp-continue")}`,
        });
        return;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "无法获取绑定状态";
      if (msg.includes("未登录")) {
        wx.redirectTo({ url: "/pages/login/login" });
        return;
      }
      this.setData({ error: msg });
    } finally {
      this.setData({ checking: false });
    }
  },

  async onGetPhoneNumber(e) {
    const detail = e.detail || {};
    if (detail.errMsg && !detail.errMsg.includes(":ok")) {
      if (!detail.errMsg.includes("deny")) {
        this.setData({ error: detail.errMsg });
      }
      return;
    }
    const phoneCode = detail.code;
    if (!phoneCode) {
      this.setData({ error: "未获取到手机号授权，请重试" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      await mpBindPhone(phoneCode);
      wx.redirectTo({
        url: `/pages/home/home?path=${encodeURIComponent("/login/mp-continue")}`,
      });
    } catch (err) {
      this.setData({
        error: err instanceof Error ? err.message : "绑定失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },
});
