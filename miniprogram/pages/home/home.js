const { h5Url, DEFAULT_H5_PATH } = require("../../utils/config");

Page({
  data: {
    url: h5Url(DEFAULT_H5_PATH),
  },

  onLoad(options) {
    const path = options.path ? decodeURIComponent(options.path) : DEFAULT_H5_PATH;
    this.setData({ url: h5Url(path) });
  },

  onShareAppMessage() {
    return {
      title: "智弘选科技",
      path: "/pages/home/home",
    };
  },
});
