import type { AiAuthType } from "./types";

export function buildAuthHeaders(authType: AiAuthType, apiKey: string): Record<string, string> {
  const key = apiKey.trim();
  if (authType === "none" || !key) return {};
  if (authType === "api-key") return { Authorization: `Api-Key ${key}` };
  if (authType === "token") return { Authorization: `Token ${key}` };
  return { Authorization: `Bearer ${key}` };
}
