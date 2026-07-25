Page({
  data: {
    loading: false,
    paying: false,
    done: false,
    error: "",
    payParams: null,
    orderNo: "",
  },

  onLoad(query) {
    try {
      const raw = query.payload ? decodeURIComponent(query.payload) : "";
      const parsed = JSON.parse(raw || "{}");
      const payParams = {
        timeStamp: String(parsed.timeStamp || ""),
        nonceStr: String(parsed.nonceStr || ""),
        package: String(parsed.package || ""),
        signType: parsed.signType || "RSA",
        paySign: String(parsed.paySign || ""),
      };
      if (!payParams.timeStamp || !payParams.paySign) {
        this.setData({ error: "支付参数无效，请返回重试" });
        return;
      }
      this.setData({
        payParams,
        orderNo: String(parsed.orderNo || ""),
      });
      // 自动拉起一次
      this.onPay();
    } catch (e) {
      this.setData({ error: e instanceof Error ? e.message : "参数解析失败" });
    }
  },

  onPay() {
    const payParams = this.data.payParams;
    if (!payParams) {
      this.setData({ error: "无支付参数" });
      return;
    }
    this.setData({ loading: true, paying: true, error: "" });
    wx.requestPayment({
      ...payParams,
      success: () => {
        this.setData({ done: true, paying: false, loading: false });
        const orderNo = this.data.orderNo;
        const path = orderNo
          ? `/settings/billing?paid=1&orderNo=${encodeURIComponent(orderNo)}`
          : "/settings/billing";
        wx.redirectTo({
          url: `/pages/home/home?path=${encodeURIComponent(path)}`,
        });
      },
      fail: (err) => {
        this.setData({
          paying: false,
          loading: false,
          error: err.errMsg || "支付取消或失败",
        });
      },
    });
  },

  onBack() {
    wx.navigateBack({
      fail: () => {
        wx.reLaunch({ url: "/pages/home/home?path=" + encodeURIComponent("/settings/billing") });
      },
    });
  },
});
