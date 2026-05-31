/** 安全解析 fetch 响应，避免空 body 导致 Unexpected end of JSON input */
export async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!text.trim()) {
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(res.ok ? "服务器返回了无效数据" : `请求失败（${res.status}）`);
  }
}
