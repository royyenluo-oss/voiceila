export async function fetchBaiduAccessToken(apiKey: string, secretKey: string): Promise<string> {
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(apiKey)}&client_secret=${encodeURIComponent(secretKey)}`;
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(30_000) });
  const j = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    throw new Error(j.error_description ?? `百度 Token 获取失败 ${res.status}`);
  }
  return j.access_token;
}
