"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { OcrTagLogEntry } from "@/lib/ocr-tag/pipeline-debug";

type Props = {
  open: boolean;
  onClose: () => void;
  entries: OcrTagLogEntry[];
  onClear: () => void;
};

type EngineInfo = {
  ocrEngineName?: string;
  llmEngineName?: string;
};

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-2">
      <p className="mb-1 text-xs font-semibold text-gray-700">{title}</p>
      <div className="text-xs text-gray-800">{children}</div>
    </div>
  );
}

function matchesEngine(entry: OcrTagLogEntry, engines: EngineInfo | null): boolean {
  if (!engines?.ocrEngineName && !engines?.llmEngineName) return true;
  if (!entry.ocrEngineName && !entry.llmEngineName) return true;
  const ocrOk = !engines.ocrEngineName || entry.ocrEngineName === engines.ocrEngineName;
  const llmOk = !engines.llmEngineName || entry.llmEngineName === engines.llmEngineName;
  return ocrOk && llmOk;
}

export function OcrTagLogPanel({ open, onClose, entries, onClear }: Props) {
  const [engines, setEngines] = useState<EngineInfo | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/ai/effective-engines", { credentials: "include" })
      .then((r) => r.json())
      .then((j: EngineInfo) => setEngines(j))
      .catch(() => setEngines(null));
  }, [open]);

  const filtered = useMemo(() => {
    const strict = entries.filter((e) => matchesEngine(e, engines));
    if (strict.length > 0) return strict;
    if (entries.length > 0 && engines?.ocrEngineName) return entries;
    return strict;
  }, [entries, engines]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-2 sm:items-center sm:p-4"
      role="dialog"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">吊牌识别日志</h3>
            {engines?.ocrEngineName || engines?.llmEngineName ? (
              <p className="text-[11px] text-gray-500">
                当前引擎：OCR {engines.ocrEngineName || "—"} · LLM {engines.llmEngineName || "—"}
                {filtered.length !== entries.length ? ` · 显示 ${filtered.length}/${entries.length} 条` : ""}
              </p>
            ) : null}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClear} className="rounded-lg border border-gray-300 px-3 py-1 text-xs">
              清空
            </button>
            <button type="button" onClick={onClose} className="rounded-lg bg-[#6366f1] px-3 py-1 text-xs text-white">
              关闭
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto space-y-4 p-4">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">
              {entries.length === 0
                ? "暂无记录。上传吊牌、采购清单等图片或点「重新解析」后会在此显示。"
                : "当前 OCR/LLM 引擎下暂无匹配日志。"}
            </p>
          ) : (
            filtered.map((e) => (
              <article key={e.id} className="space-y-2 rounded-xl border border-indigo-100 bg-[#eef2ff] p-3">
                <p className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                  <span className="font-medium text-indigo-800">
                    {e.step === "upload-ocr-tag" ? "图片识别" : "重新解析"}
                  </span>
                  <span>{new Date(e.at).toLocaleString("zh-CN")}</span>
                  {e.ocrEngineName ? <span>OCR：{e.ocrEngineName}</span> : null}
                  {e.llmEngineName ? <span>LLM：{e.llmEngineName}</span> : null}
                  <span>模型：{e.model}</span>
                  {e.error ? <span className="text-red-600">错误：{e.error}</span> : null}
                </p>
                <Block title="【1】OCR 逐行识别">
                  {e.paddle.lines.length === 0 ? (
                    <p className="text-gray-500">无逐行数据</p>
                  ) : (
                    <ol className="list-decimal list-inside space-y-0.5 font-mono">
                      {e.paddle.lines.map((line) => (
                        <li key={`${e.id}-${line.index}`}>
                          <span className="text-gray-500">#{line.index}</span> {line.text}
                          {line.score != null ? (
                            <span className="ml-1 text-[10px] text-gray-400">({line.score})</span>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="mt-2 text-[10px] text-gray-500">合并全文：</p>
                  <pre className="mt-0.5 max-h-32 overflow-auto whitespace-pre-wrap rounded border border-gray-100 bg-white p-2 font-mono text-[11px]">
                    {e.paddle.fullText || "(空)"}
                  </pre>
                </Block>
                <Block title="【2】结构化 · system 提示词">
                  <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded border border-gray-100 bg-white p-2 font-mono text-[10px]">
                    {e.qwen.system}
                  </pre>
                </Block>
                <Block title="【2】结构化 · user 提示词">
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded border border-gray-100 bg-white p-2 font-mono text-[10px]">
                    {e.qwen.user}
                  </pre>
                </Block>
                {e.qwen.raw ? (
                  <Block title="【3】结构化 · 模型原始返回">
                    <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded border border-gray-100 bg-white p-2 font-mono text-[11px]">
                      {e.qwen.raw}
                    </pre>
                  </Block>
                ) : null}
                {e.qwen.parsed ? (
                  <Block title="【3b】结构化 · 解析 JSON（合并前）">
                    <pre className="overflow-auto rounded border border-gray-100 bg-white p-2 font-mono text-[11px]">
                      {JSON.stringify(e.qwen.parsed, null, 2)}
                    </pre>
                    {e.qwen.ruleFallback ? <p className="mt-1 text-amber-700">模型调用失败，已用规则兜底合并</p> : null}
                  </Block>
                ) : null}
                <Block title="【4】最终回填结果">
                  <pre className="overflow-auto rounded border border-gray-100 bg-white p-2 font-mono text-[11px]">
                    {JSON.stringify(e.final, null, 2)}
                  </pre>
                </Block>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
