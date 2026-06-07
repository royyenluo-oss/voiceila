import type { AssistantScriptsConfig } from "./assistant-defaults";
import { getMenuBriefText as getBuiltinMenuBrief, getMenuGuideText as getBuiltinMenuGuide } from "./menu-descriptions";
import { getUiHintText } from "./ui-hints";

export type AvatarPose = "smile" | "talking" | "listening" | "blink" | "happy";

export const AVATAR_POSE_SRC: Record<AvatarPose, string> = {
  smile: "/assistant/voiceila-smile.svg",
  talking: "/assistant/voiceila-talking.svg",
  listening: "/assistant/voiceila-listening.svg",
  blink: "/assistant/voiceila-blink.svg",
  happy: "/assistant/voiceila-happy.svg",
};

export function getMenuBriefWithConfig(
  scripts: AssistantScriptsConfig | null,
  menuKey: string,
  label: string
): string {
  const custom = scripts?.menuBriefs?.[menuKey];
  if (custom?.trim()) return custom.trim();
  return getBuiltinMenuBrief(menuKey, label);
}

export function getMenuGuideWithConfig(
  scripts: AssistantScriptsConfig | null,
  menuKey: string,
  label: string
): string {
  const custom = scripts?.menuGuides?.[menuKey];
  if (custom?.trim()) return custom.trim();
  return getBuiltinMenuGuide(menuKey, label);
}

export function getUiHintWithConfig(
  scripts: AssistantScriptsConfig | null,
  hintKey: string
): string | null {
  const custom = scripts?.uiHints?.[hintKey];
  if (custom?.trim()) return custom.trim();
  return getUiHintText(hintKey);
}

export function pickRandom<T>(items: T[]): T | null {
  if (!items.length) return null;
  return items[Math.floor(Math.random() * items.length)] ?? null;
}
