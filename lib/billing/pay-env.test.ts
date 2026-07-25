import { describe, expect, it } from "vitest";
import { availablePayChannels, resolvePayClientEnv } from "./pay-env";

describe("billing pay-env", () => {
  it("miniprogram and wechat browser only wechat", () => {
    expect(availablePayChannels(resolvePayClientEnv({ isMiniProgram: true }))).toEqual(["wechat"]);
    expect(availablePayChannels(resolvePayClientEnv({ isWechatBrowser: true }))).toEqual(["wechat"]);
  });

  it("other allows alipay and wechat", () => {
    expect(availablePayChannels(resolvePayClientEnv({}))).toEqual(["alipay", "wechat"]);
  });
});
