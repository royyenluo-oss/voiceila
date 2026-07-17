const { postLocationPick } = require("../../utils/location-pick");

Page({
  onLoad(options) {
    const pickId = (options.pickId || "").trim();
    if (!pickId) {
      wx.navigateBack();
      return;
    }

    wx.chooseLocation({
      success: async (res) => {
        try {
          await postLocationPick(pickId, res);
        } catch (e) {
          wx.showToast({
            title: e instanceof Error ? e.message : "保存选点失败",
            icon: "none",
          });
        }
        wx.navigateBack();
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || "";
        if (!msg.includes("cancel")) {
          wx.showToast({
            title: "需要位置权限才能选点",
            icon: "none",
          });
        }
        wx.navigateBack();
      },
    });
  },
});
