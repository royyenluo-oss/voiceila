/**
 * 启动页：优先进业务 web-view（Cookie 在 web-view 内），勿默认甩到原生登录。
 * 未登录时由 H5 middleware / LoginScreen 再引导登录。
 */
Page({
  onLoad() {
    wx.reLaunch({ url: "/pages/home/home" });
  },
});
