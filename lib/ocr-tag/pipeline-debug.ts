import type { OcrTagJson } from "./tag-json";

export type PaddleOcrLineItem = {
  index: number;
  text: string;
  score?: number;
};

export type OcrTagPipelineDebug = {
  at: string;
  step: "upload-ocr-tag" | "reparse-ocr-tag";
  model: string;
  ocrEngineName?: string;
  llmEngineName?: string;
  paddle: {
    fullText: string;
    lines: PaddleOcrLineItem[];
  };
  qwen: {
    system: string;
    user: string;
    raw?: string;
    parsed?: OcrTagJson;
    ruleFallback?: boolean;
  };
  final: OcrTagJson;
};

export type OcrTagLogEntry = OcrTagPipelineDebug & {
  id: string;
  error?: string;
};

export function buildOcrTagDebug(payload: Omit<OcrTagPipelineDebug, "at"> & { at?: string }): OcrTagPipelineDebug {
  return {
    ...payload,
    at: payload.at ?? new Date().toISOString(),
  };
}
