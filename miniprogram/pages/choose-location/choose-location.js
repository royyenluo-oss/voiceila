const { postLocationPick } = require("../../utils/location-pick");
const { h5Url } = require("../../utils/config");

Page({
  data: {
    loading: false,
    error: "",
  },

  onLoad(options) {
    this.pickId = (options.pickId || "").trim();
    this.returnPath = options.returnPath
      ? decodeURIComponent(options.returnPath)
      : "/settings";
    if (!this.pickId) {
      this.setData({ error: "缺少选点参数，请返回重试" });
    }
  },

  onCancel() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: "/pages/home/home" }) });
  },

  /** 必须由用户点击触发；onLoad 里直接 chooseLocation 会被微信拒绝且无 POST */
  onChooseTap() {
    if (!this.pickId || this.data.loading) return;
    this.setData({ loading: true, error: "" });

    wx.chooseLocation({
      success: async (res) => {
        const payload = {
          pickId: this.pickId,
          poiName: res.name || "",
          address: res.address || res.name || "",
          latitude: res.latitude,
          longitude: res.longitude,
        };

        let posted = false;
        try {
          await postLocationPick(this.pickId, res);
          posted = true;
        } catch (e) {
          console.error("[choose-location] post failed", e);
        }

        // 无论 POST 是否成功，都把结果写回上一页 web-view（query 兜底）
        this.applyResultToWebView(payload, posted);
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || "";
        if (msg.includes("cancel") || msg.includes("取消")) {
          this.setData({ loading: false });
          return;
        }
        this.setData({
          loading: false,
          error: "需要位置权限才能选点，请在设置中开启后重试",
        });
        wx.showToast({ title: "需要位置权限", icon: "none" });
      },
    });
  },

  applyResultToWebView(payload, posted) {
    try {
      wx.setStorageSync("voiceila_mp_loc_pick", payload);
    } catch (e) {
      /* ignore */
    }

    const enc = encodeURIComponent(JSON.stringify(payload));
    const base = this.returnPath || "/settings";
    const sep = base.includes("?") ? "&" : "?";
    const nextPath = `${base}${sep}mp_loc=${enc}${posted ? "&mp_loc_posted=1" : ""}`;

    const pages = getCurrentPages();
    const prev = pages.length >= 2 ? pages[pages.length - 2] : null;
    if (prev && typeof prev.setData === "function") {
      try {
        prev.setData({ url: h5Url(nextPath) });
      } catch (e) {
        console.error("[choose-location] setData prev failed", e);
      }
    }

    wx.navigateBack({
      fail: () => {
        wx.reLaunch({
          url: `/pages/home/home?path=${encodeURIComponent(nextPath)}`,
        });
      },
      complete: () => {
        this.setData({ loading: false });
      },
    });
  },
});
