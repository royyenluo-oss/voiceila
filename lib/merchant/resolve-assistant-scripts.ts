import type { Pool } from "pg";
import { resolveEffectiveTts } from "@/lib/ai/resolve-config";
import { DEFAULT_ASSISTANT_SCRIPTS, parseAssistantScripts, type AssistantScriptsConfig } from "./assistant-defaults";

export async function resolveAssistantScripts(
  pool: Pool,
  merchantId: string | null
): Promise<AssistantScriptsConfig> {
  const tts = await resolveEffectiveTts(pool, merchantId);
  if (!tts) return { ...DEFAULT_ASSISTANT_SCRIPTS };
  const raw = tts.extra_config?.assistant_scripts;
  return parseAssistantScripts(raw);
}
