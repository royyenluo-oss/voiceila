/** 百度短文本在线合成 — 音库与发音人（per 参数） */

export type BaiduVoiceLibrary = "basic" | "premium" | "premium_plus" | "llm";

export type BaiduVoiceOption = {
  per: number;
  name: string;
  library: BaiduVoiceLibrary;
  scene?: string;
};

export const BAIDU_VOICE_LIBRARY_LABELS: Record<BaiduVoiceLibrary, string> = {
  basic: "基础音库",
  premium: "精品音库",
  premium_plus: "臻品音库",
  llm: "大模型音库",
};

/** 常用发音人；完整列表见 https://cloud.baidu.com/doc/SPEECH/s/Rluv3uq3d */
export const BAIDU_VOICES: BaiduVoiceOption[] = [
  { per: 0, name: "度小美", library: "basic", scene: "标准女主播" },
  { per: 1, name: "度小宇", library: "basic", scene: "亲切男声" },
  { per: 3, name: "度逍遥", library: "basic", scene: "情感男声" },
  { per: 4, name: "度丫丫", library: "basic", scene: "童声" },
  { per: 5003, name: "度逍遥", library: "premium", scene: "情感男声" },
  { per: 5118, name: "度小鹿", library: "premium", scene: "甜美女声" },
  { per: 106, name: "度博文", library: "premium", scene: "专业男主播" },
  { per: 103, name: "度米朵", library: "premium", scene: "可爱童声" },
  { per: 110, name: "度小童", library: "premium", scene: "童声主播" },
  { per: 111, name: "度小萌", library: "premium", scene: "软萌妹子" },
  { per: 5, name: "度小娇", library: "premium", scene: "成熟女主播" },
  { per: 4003, name: "度逍遥", library: "premium_plus", scene: "情感男声" },
  { per: 4106, name: "度博文", library: "premium_plus", scene: "专业男主播" },
  { per: 4119, name: "度小鹿", library: "premium_plus", scene: "甜美女声" },
  { per: 4105, name: "度灵儿", library: "premium_plus", scene: "清激女声" },
  { per: 4117, name: "度小乔", library: "premium_plus", scene: "活泼女声" },
  { per: 4100, name: "度小雯", library: "premium_plus", scene: "活力女主播" },
  { per: 4103, name: "度米朵", library: "premium_plus", scene: "可爱女声" },
  { per: 4189, name: "度涵竹", library: "llm", scene: "开朗女声" },
  { per: 4194, name: "度嫣然", library: "llm", scene: "活泼女声" },
  { per: 4193, name: "度泽言", library: "llm", scene: "开朗男声" },
  { per: 4196, name: "度清影", library: "llm", scene: "甜美女声" },
  { per: 6567, name: "度小柔", library: "llm", scene: "温柔女声" },
  { per: 20100, name: "度小粤", library: "llm", scene: "粤语女声" },
];

export function parseVoiceLibrary(raw: unknown): BaiduVoiceLibrary {
  const s = String(raw ?? "basic");
  if (s === "premium" || s === "premium_plus" || s === "llm" || s === "basic") return s;
  return "basic";
}

export function voicesForLibrary(library: BaiduVoiceLibrary): BaiduVoiceOption[] {
  return BAIDU_VOICES.filter((v) => v.library === library);
}

export function findVoice(per: number): BaiduVoiceOption | undefined {
  return BAIDU_VOICES.find((v) => v.per === per);
}

export function inferLibraryFromPer(per: number): BaiduVoiceLibrary {
  return findVoice(per)?.library ?? "basic";
}

export function voiceVolMax(library: BaiduVoiceLibrary): number {
  return library === "basic" ? 9 : 15;
}

export function resolveBaiduPer(extra: Record<string, unknown>, modelName: string): number {
  const modelStr = String(modelName ?? "").trim();
  const fromModel = Number(modelStr);
  // model_name 与百度 per 一一对应，优先于 extra_config.per（避免 per 仍为 0 时覆盖用户设置）
  if (modelStr !== "" && Number.isFinite(fromModel)) return fromModel;
  if (extra.per !== undefined && extra.per !== null && String(extra.per).trim() !== "") {
    const fromExtra = Number(extra.per);
    if (Number.isFinite(fromExtra)) return fromExtra;
  }
  return 0;
}

/** 保存/合成前统一 model_name 与 extra_config.per、voice_library */
export function normalizeBaiduTtsFields(
  modelName: string,
  extra: Record<string, unknown>
): { model_name: string; extra_config: Record<string, unknown> } {
  const per = resolveBaiduPer(extra, modelName);
  const library = parseVoiceLibrary(extra.voice_library ?? inferLibraryFromPer(per));
  return {
    model_name: String(per),
    extra_config: {
      ...extra,
      per,
      voice_library: library,
    },
  };
}

export function voiceDisplayLabel(v: BaiduVoiceOption): string {
  return v.scene ? `${v.name}（${v.scene}）` : v.name;
}
