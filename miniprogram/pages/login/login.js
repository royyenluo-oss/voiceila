Page({
  data: {
    agreed: false,
    loading: false,
    error: "",
  },

  /**
   * 若从业务页误入且 web-view 会话仍有效：用户点一次「微信登录」仍会走完整流程。
   * 冷启动入口已改为 index→home，此处不再强制踢回。
   */
  onShow() {},

  onAgreeChange(e) {
    const values = e.detail.value || [];
    const agreed = values.indexOf("yes") >= 0;
    this.setData({
      agreed,
      error: agreed ? "" : this.data.error,
    });
  },

  async onWechatLogin() {
    if (!this.data.agreed) {
      this.setData({ error: "请先阅读并同意用户协议与隐私政策" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const code = await new Promise((resolve, reject) => {
        wx.login({
          success: (res) => {
            if (res.code) resolve(res.code);
            else reject(new Error("wx.login 未返回 code"));
          },
          fail: (err) => reject(new Error(err.errMsg || "wx.login 失败")),
        });
      });
      // web-view 须打开 H5 页面写 Cookie；勿直接打开 /api/ 路径（会超时）
      const loginPath = `/login/mp?code=${encodeURIComponent(code)}`;
      wx.redirectTo({
        url: `/pages/home/home?path=${encodeURIComponent(loginPath)}`,
      });
    } catch (e) {
      this.setData({
        error: e instanceof Error ? e.message : "登录失败",
      });
    } finally {
      this.setData({ loading: false });
    }
  },
});
