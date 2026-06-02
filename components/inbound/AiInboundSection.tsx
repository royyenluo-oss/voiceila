"use client";

import type { Dispatch, SetStateAction } from "react";
import { useCallback, useRef, useState } from "react";
import { parseInboundItemsFromOcrText } from "@/lib/inbound-ocr";
import { parseInboundExcel, type ExcelColumnMapping, type ExcelField } from "@/lib/inbound-excel";
import { mergeDraftLines, ocrItemToLine } from "@/lib/inbound-merge";
import type { InboundLineDraft } from "@/lib/inbound-types";
import { STOCK_SIZES } from "@/lib/inbound-types";

type ScanMode = "tags" | "sheet";

type TesseractWorker = Awaited<
  ReturnType<(typeof import("tesseract.js"))["createWorker"]>
>;

const FIELD_LABELS: Record<ExcelField, string> = {
  sku: "商品编号 / SKU",
  productName: "商品名称",
  style: "款式",
  color: "颜色",
  size: "尺码列",
  quantity: "数量列",
  cost: "成本价",
  sale: "售价",
  member: "会员价",
};

type Props = {
  isMobile: boolean;
  defaultProductTypeId: string;
  setLines: Dispatch<SetStateAction<InboundLineDraft[]>>;
  setBanner: (text: string, kind: "info" | "error" | "success") => void;
};

export function AiInboundSection({ isMobile, defaultProductTypeId, setLines, setBanner }: Props) {
  const [aiLoading, setAiLoading] = useState(false);
  const [ocrHint, setOcrHint] = useState<string[]>([]);
  const [scanMode, setScanMode] = useState<ScanMode | null>(null);
  const [showScanPicker, setShowScanPicker] = useState(false);
  const [excelBuffer, setExcelBuffer] = useState<ArrayBuffer | null>(null);
  const [excelHeaders, setExcelHeaders] = useState<string[]>([]);
  const [excelMapping, setExcelMapping] = useState<ExcelColumnMapping>({});
  const [showExcelMap, setShowExcelMap] = useState(false);

  const pcFileRef = useRef<HTMLInputElement>(null);
  const mobileFileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const appendLines = useCallback(
    (incoming: InboundLineDraft[]) => {
      if (incoming.length === 0) return;
      setLines((prev) => {
        const keep = prev.filter((l) => l.productCode.trim() || l.style.trim() || l.productName.trim() || totalQty(l) > 0);
        return mergeDraftLines([...keep, ...incoming]);
      });
    },
    [setLines]
  );

  const runOcr = useCallback(
    async (files: File[], mode: ScanMode) => {
      if (files.length === 0) return;
      setOcrHint([]);
      setBanner("", "info");
      let worker: TesseractWorker | undefined;
      const mergedIncoming: InboundLineDraft[] = [];
      const hints: string[] = [];

      try {
        const { createWorker } = await import("tesseract.js");
        worker = await createWorker("chi_sim+eng");
        if (mode === "sheet" && files.length > 1) {
          const chunks: string[] = [];
          for (const file of files) {
            const {
              data: { text },
            } = await worker.recognize(file);
            chunks.push(text);
          }
          const parsed = parseInboundItemsFromOcrText(chunks.join("\n\n"));
          if (parsed.length === 0) {
            hints.push("未识别到入库单/吊牌信息，请检查照片清晰度");
          } else {
            mergedIncoming.push(...parsed.map((p) => ocrItemToLine(p, defaultProductTypeId)));
          }
        } else {
          for (const file of files) {
            try {
              const {
                data: { text },
              } = await worker.recognize(file);
              const parsed = parseInboundItemsFromOcrText(text);
              if (parsed.length === 0) {
                hints.push(`${file.name}：未识别到有效商品信息，请重新拍摄`);
              } else {
                mergedIncoming.push(...parsed.map((p) => ocrItemToLine(p, defaultProductTypeId)));
              }
            } catch {
              hints.push(`${file.name}：识别失败`);
            }
          }
        }
      } finally {
        if (worker) {
          try {
            await worker.terminate();
          } catch {
            /* ignore */
          }
        }
      }

      setOcrHint(hints);
      if (mergedIncoming.length > 0) {
        appendLines(mergedIncoming);
        setBanner(`已合并识别 ${mergedIncoming.length} 条记录（已按 SKU+颜色+款式 合并尺码）`, "success");
      } else if (hints.length === 0) {
        setBanner("未识别到入库单/吊牌信息，请检查照片清晰度", "error");
      }
    },
    [appendLines, defaultProductTypeId, setBanner]
  );

  const handleExcelBuffer = useCallback(
    (buf: ArrayBuffer, mapping?: ExcelColumnMapping) => {
      const r = parseInboundExcel(buf, defaultProductTypeId, mapping);
      setExcelHeaders(r.headers);
      setExcelBuffer(buf);
      if (r.lines.length > 0) {
        appendLines(r.lines);
        setShowExcelMap(false);
        setExcelMapping({});
        const w = r.warnings.filter(Boolean).join("；");
        setBanner(w ? `Excel 已解析。${w}` : "Excel 解析完成", "success");
      } else {
        setShowExcelMap(true);
        setBanner("未识别到部分字段，请手动选择列名后重试", "error");
      }
    },
    [appendLines, defaultProductTypeId, setBanner]
  );

  const applyExcelMapping = () => {
    if (!excelBuffer) {
      setBanner("请先选择 Excel 文件", "error");
      return;
    }
    handleExcelBuffer(excelBuffer, excelMapping);
  };

  const processPcFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const excels = files.filter((f) => /\.xlsx?$/i.test(f.name));
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (excels.length > 1) {
      setBanner("一次仅支持 1 个 Excel，已使用第一个文件", "info");
    }
    setAiLoading(true);
    try {
      if (excels[0]) {
        const buf = await excels[0].arrayBuffer();
        handleExcelBuffer(buf);
      }
      if (images.length) {
        await runOcr(images, "tags");
      }
    } finally {
      setAiLoading(false);
      if (pcFileRef.current) pcFileRef.current.value = "";
    }
  };

  const processMobileFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const excels = files.filter((f) => /\.xlsx?$/i.test(f.name));
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (excels.length > 1) setBanner("一次仅支持 1 个 Excel", "info");
    setAiLoading(true);
    try {
      if (excels[0]) {
        const buf = await excels[0].arrayBuffer();
        handleExcelBuffer(buf);
      }
      if (images.length) {
        await runOcr(images, "tags");
      }
    } finally {
      setAiLoading(false);
      if (mobileFileRef.current) mobileFileRef.current.value = "";
    }
  };

  const onCameraChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!scanMode || files.length === 0) return;
    setAiLoading(true);
    try {
      await runOcr(files, scanMode);
    } finally {
      setAiLoading(false);
    }
    setShowScanPicker(false);
    setScanMode(null);
  };

  const openCameraWithMode = (mode: ScanMode) => {
    setScanMode(mode);
    setShowScanPicker(false);
    queueMicrotask(() => cameraRef.current?.click());
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white/80 p-4 shadow-sm sm:p-5">
      <h3 className="text-lg font-semibold text-gray-900">AI批量入库（入库单 / 吊牌 / Excel）</h3>
      <p className="mt-1 text-sm text-gray-500">
        支持手写/打印入库单、多张吊牌、多模板 Excel；识别后统一为多尺码一行，可编辑后点击「入库」。
      </p>

      {isMobile ? (
        <div className="mt-4 flex flex-col gap-3">
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => setShowScanPicker(true)}
            className="min-h-12 w-full rounded-xl bg-indigo-600 py-3 text-base font-semibold text-white shadow active:scale-[0.99] disabled:opacity-50"
          >
            摄像头快速扫描
          </button>
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => mobileFileRef.current?.click()}
            className="min-h-12 w-full rounded-xl border-2 border-indigo-200 bg-indigo-50 py-3 text-base font-semibold text-indigo-800 disabled:opacity-50"
          >
            选择文件快速入库
          </button>
          <input
            ref={mobileFileRef}
            type="file"
            className="hidden"
            accept="image/*,.xlsx,.xls"
            multiple
            onChange={(e) => void processMobileFiles(e.target.files)}
          />
          <input
            ref={cameraRef}
            type="file"
            className="hidden"
            accept="image/*"
            capture="environment"
            multiple={scanMode === "tags"}
            onChange={(e) => void onCameraChange(e)}
          />

          {showScanPicker ? (
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4" role="dialog">
              <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl">
                <p className="text-center text-sm font-medium text-gray-800">选择扫描模式</p>
                <button
                  type="button"
                  className="mt-4 min-h-12 w-full rounded-xl bg-gray-900 py-3 text-base font-medium text-white"
                  onClick={() => openCameraWithMode("tags")}
                >
                  多张吊牌（连拍追加）
                </button>
                <button
                  type="button"
                  className="mt-3 min-h-12 w-full rounded-xl border border-gray-300 py-3 text-base font-medium text-gray-800"
                  onClick={() => openCameraWithMode("sheet")}
                >
                  单张入库单（多图合并识别）
                </button>
                <button
                  type="button"
                  className="mt-3 w-full py-2 text-sm text-gray-500"
                  onClick={() => {
                    setShowScanPicker(false);
                    setScanMode(null);
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 p-4">
          <input
            ref={pcFileRef}
            type="file"
            accept="image/*,.xlsx,.xls"
            multiple
            disabled={aiLoading}
            onChange={(e) => void processPcFiles(e.target.files)}
            className="block w-full text-sm text-gray-700 file:mr-3 file:min-h-12 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-4 file:py-3 file:text-white"
          />
          <p className="mt-2 text-xs text-gray-500">可同时选择多张图片 + 至多 1 个 Excel，自动合并识别结果。</p>
        </div>
      )}

      {aiLoading ? (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-indigo-100 bg-indigo-50/80 px-4 py-3">
          <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          <span className="text-sm text-indigo-900">正在识别，请稍候…</span>
        </div>
      ) : null}

      {ocrHint.length > 0 ? (
        <ul className="mt-3 list-inside list-disc rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {ocrHint.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      ) : null}

      {showExcelMap && excelHeaders.length > 0 ? (
        <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-sm font-medium text-amber-950">未识别到部分列，请手动映射后重新解析</p>
          {(Object.keys(FIELD_LABELS) as ExcelField[]).map((field) => (
            <label key={field} className="block text-xs text-gray-700">
              <span className="mb-1 block">{FIELD_LABELS[field]}</span>
              <select
                className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm"
                value={excelMapping[field] ?? ""}
                onChange={(e) =>
                  setExcelMapping((m) => ({
                    ...m,
                    [field]: e.target.value || undefined,
                  }))
                }
              >
                <option value="">（不映射）</option>
                {excelHeaders.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button
            type="button"
            onClick={applyExcelMapping}
            className="w-full rounded-lg bg-amber-700 py-2.5 text-sm font-medium text-white"
          >
            按映射重新解析 Excel
          </button>
        </div>
      ) : null}
    </section>
  );
}

function totalQty(l: InboundLineDraft) {
  return STOCK_SIZES.reduce((s, k) => s + (l.sizeQty[k] ?? 0), 0);
}
