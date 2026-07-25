import { describe, expect, it } from "vitest";
import {
  ASSISTANT_SHORTCUTS,
  initialChatState,
  promptForShortcut,
  reduceChatOnUserMessage,
} from "./chat-flows";

describe("assistant chat-flows", () => {
  it("shortcuts include sales and inbound prompts", () => {
    expect(ASSISTANT_SHORTCUTS.map((s) => s.id)).toEqual(
      expect.arrayContaining(["sales", "inbound_photo", "stock", "slow_movers"])
    );
    expect(promptForShortcut("sales")).toContain("开");
  });

  it("开单后进入追问，再给明细时交给 UI 查库存", () => {
    let { state } = reduceChatOnUserMessage(initialChatState(), "帮我开个单子");
    expect(state.pendingIntent).toBe("sales");
    expect(state.messages.at(-1)?.text).toMatch(/告诉我|套装|货号/);

    const next = reduceChatOnUserMessage(state, "套装1件");
    expect(next.resolveSalesQuery).toBe("套装1件");
    expect(next.state.pendingIntent).toBe("sales");
    expect(next.state.messages.at(-1)?.text).toMatch(/匹配/);
  });

  it("拍照入库给出去入库动作", () => {
    const { state } = reduceChatOnUserMessage(initialChatState(), "帮我拍照入库");
    expect(state.messages.at(-1)?.action?.href).toContain("/inbound");
  });

  it("带数量的商品描述可直接触发开单匹配", () => {
    const { resolveSalesQuery } = reduceChatOnUserMessage(initialChatState(), "套装1件");
    expect(resolveSalesQuery).toBe("套装1件");
  });
});
