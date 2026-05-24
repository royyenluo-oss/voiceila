export async function dashscopeChatCompletionText(params: {
  apiKey: string;
  model: string;
  system: string;
  user: string;
  timeoutMs: number;
  temperature?: number;
}): Promise<string> {
  const res = await fetch("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
      temperature: params.temperature ?? 0.1,
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });
  const raw = await res.text();
  if (!res.ok) {
    let hint = raw.slice(0, 400);
    try {
      const j = JSON.parse(raw) as { error?: { message?: string } };
      if (j?.error?.message) hint = j.error.message;
    } catch {
      /* ignore */
    }
    throw new Error(`通义千问调用失败 ${res.status}：${hint}`);
  }
  let data: { choices?: { message?: { content?: string } }[] };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error("通义千问返回非 JSON");
  }
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== "string") {
    throw new Error("模型未返回文本内容");
  }
  return content;
}
