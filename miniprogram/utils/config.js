/** H5 主站（业务域名须与此一致） */
const BASE_URL = "https://www.zhihongxuan.com";

/** 登录后 WebView 默认落地页 */
const DEFAULT_H5_PATH = "/store-select";

module.exports = {
  BASE_URL,
  DEFAULT_H5_PATH,
  h5Url(path) {
    const p = path && path.startsWith("/") ? path : `/${path || ""}`;
    return `${BASE_URL}${p}`;
  },
};
