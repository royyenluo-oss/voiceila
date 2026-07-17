export const mockOcrResult = {
  text: "商品编号: MOCK001\n商品名称: 测试\n颜色: 黑\n尺码: 100",
  structured: {
    productCode: "MOCK001",
    style: "测试",
    color: "黑",
    size: "100",
    costPrice: 50,
  },
};

export function mockUnifiedAiClient() {
  return {
    runOcr: async () => ({ ok: true, text: mockOcrResult.text }),
    runLlmStruct: async () => ({ ok: true, data: mockOcrResult.structured }),
  };
}
