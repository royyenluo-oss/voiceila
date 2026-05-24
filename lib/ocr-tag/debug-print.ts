/** 服务端调试输出：在运行 npm run dev 的终端查看。设 OCR_TAG_DEBUG=0 可关闭 */
export function ocrTagDebugEnabled() {
  return process.env.OCR_TAG_DEBUG !== "0";
}

const sep = "═".repeat(60);

export function printOcrTagPipeline(payload: {
  tag: string;
  paddleOcrText: string;
  qwenSystem: string;
  qwenUser: string;
  qwenModelRaw?: string;
  qwenParsed?: unknown;
  finalResult: unknown;
}) {
  if (!ocrTagDebugEnabled()) return;
  const lines = [
    "",
    sep,
    `[ocr-tag debug] ${payload.tag} @ ${new Date().toISOString()}`,
    sep,
    "【1】PaddleOCR 输出（纯文本）",
    "─".repeat(40),
    payload.paddleOcrText || "(空)",
    "",
    "【2】通义千问 · system 提示词",
    "─".repeat(40),
    payload.qwenSystem,
    "",
    "【2】通义千问 · user 提示词",
    "─".repeat(40),
    payload.qwenUser,
  ];
  if (payload.qwenModelRaw !== undefined) {
    lines.push("", "【3】通义千问 · 模型原始返回", "─".repeat(40), payload.qwenModelRaw || "(空)");
  }
  if (payload.qwenParsed !== undefined) {
    lines.push("", "【3b】通义千问 · 解析后 JSON（合并前）", "─".repeat(40), JSON.stringify(payload.qwenParsed, null, 2));
  }
  lines.push("", "【4】最终输出（合并规则后返回前端）", "─".repeat(40), JSON.stringify(payload.finalResult, null, 2), sep, "");
  console.log(lines.join("\n"));
}
