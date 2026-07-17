"use client";

import type { VoiceIntent, H5VoicePage, H5VoicePageHandler } from "@/lib/voice/types";

const handlers = new Map<H5VoicePage, H5VoicePageHandler["execute"]>();

export function registerH5VoicePageHandler(page: H5VoicePage, execute: H5VoicePageHandler["execute"]) {
  handlers.set(page, execute);
  return () => {
    handlers.delete(page);
  };
}

export async function runH5VoicePageHandler(page: H5VoicePage, intent: VoiceIntent): Promise<string | null> {
  const fn = handlers.get(page);
  if (!fn) return null;
  return fn(intent);
}

export function hasH5VoicePageHandler(page: H5VoicePage): boolean {
  return handlers.has(page);
}
