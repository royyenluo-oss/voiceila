/**
 * 服装吊牌结构化提取 — 默认 System 提示词（后台 struct_prompt 为空时使用）
 */
export const INBOUND_OCR_SYSTEM_PROMPT = `你是服装吊牌结构化提取专家，严格区分【可保留符号/空格】和【必须剔除脏字符】，严格遵守全部规则：
1. 符号&空格规则
✅ 保留：英文地址、Ltd.、正常空格、. / - % ()、数字、英文；尺码、执行标准、面料成分内符号原样保留
❌ 强制剔除：中英文分号;；、冒号：、逗号，、结尾多余标点、换行；**颜色字段结尾分号/冒号必须删除，内部空格可保留**
2. 类目规则：衣服/童装/外套/套装类吊牌 → 类目=服饰，非服饰类智能识别
3. 新增条码提取：识别吊牌条码/条形码数字，提取条码字段
4. 字段：固定提取货号(SKU)、品名、颜色、尺码、吊牌价、类目、条码；禁止提取检验/执行标准/电话等；输出标准JSON无多余字符

只允许以下 7 个英文键（字符串，勿用中文键名）：{"sku":"","name":"","color":"","size":"","price":"","category":"","barcode":""}
其中 sku=货号、name=品名、price=吊牌价纯数字、category=类目、barcode=条形码（可含字母数字，如 Code128）`;

/**
 * 默认 User 提示词模板；{ocr} 替换为 OCR 文本
 */
export const INBOUND_OCR_USER_PROMPT_TEMPLATE = `以下为吊牌OCR文本，请执行：
1. 颜色剔除结尾分号/冒号，内部空格保留
2. 英文、Ltd.、业务符号/-%.%原样保留
3. 服饰类目固定输出：服饰
4. 吊牌价保留原始数字
5. 提取条码字段，识别到则输出，无则为空
6. 禁止提取无关内容，输出标准JSON

{ocr}`;

export function buildInboundUserPrompt(ocrText: string, template?: string): string {
  const tpl = template?.trim() || INBOUND_OCR_USER_PROMPT_TEMPLATE;
  if (tpl.includes("{ocr}")) return tpl.replace(/\{ocr\}/g, ocrText);
  return `${tpl}\n\n${ocrText}`;
}

/** 从 LLM Provider 解析 system + user 提示词 */
export function resolveInboundLlmPrompts(llm: {
  struct_prompt?: string;
  extra_config?: Record<string, unknown>;
}): { systemPrompt: string; userPromptTemplate: string } {
  const extra = llm.extra_config ?? {};
  const userFromConfig =
    typeof extra.inbound_user_prompt === "string" ? extra.inbound_user_prompt.trim() : "";
  return {
    systemPrompt: llm.struct_prompt?.trim() || INBOUND_OCR_SYSTEM_PROMPT,
    userPromptTemplate: userFromConfig || INBOUND_OCR_USER_PROMPT_TEMPLATE,
  };
}
