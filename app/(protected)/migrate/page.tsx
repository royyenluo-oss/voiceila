"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import {
  parseInventoryFromOcrText,
  parseMembersFromOcrText,
  parseOrdersFromOcrText,
  type ConflictMode,
  type MigrateInventoryRow,
  type MigrateMemberRow,
  type MigrateOrderRow,
} from "@/lib/migrate-parsers";
import { assertExcelFile, parseInventoryExcel, parseMemberExcel, parseOrderExcel } from "@/lib/migrate-excel";
import { importInventory, importMembers, importOrders, type ImportFailure } from "@/lib/migrate-import";
import {
  downloadMigrateInventoryTemplate,
  downloadMigrateMemberTemplate,
  downloadMigrateOrderTemplate,
  downloadMigratePreviewWorkbook,
} from "@/lib/migrate-template-export";
import {
  issueMessageForRow,
  issuesToRowSet,
  mergePreviewIssues,
  validateInventoryPreview,
  validateMemberPreview,
  validateOrderPreview,
  type PreviewIssue,
} from "@/lib/migrate-preview-issues";
import {
  precheckInventoryDuplicates,
  precheckMemberDuplicates,
  precheckOrderDuplicates,
} from "@/lib/migrate-precheck";

type Store = { id: string; name: string };
type MainTab = "ocr" | "excel";
type DataKind = "inventory" | "order" | "member";

const CONFLICT_OPTIONS: { id: ConflictMode; label: string }[] = [
  { id: "skip", label: "跳过重复" },
  { id: "overwrite", label: "覆盖更新" },
  { id: "new", label: "仅新增（自动调整编号）" },
];

export default function MigratePage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<string | null>(() => getCurrentStoreCookie());
  const [mainTab, setMainTab] = useState<MainTab>("ocr");
  const [dataKind, setDataKind] = useState<DataKind>("inventory");
  const [conflictMode, setConflictMode] = useState<ConflictMode>("skip");

  const [ocrFiles, setOcrFiles] = useState<File[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [parseBusy, setParseBusy] = useState(false);
  const [ocrText, setOcrText] = useState("");

  const [invPreview, setInvPreview] = useState<MigrateInventoryRow[]>([]);
  const [memPreview, setMemPreview] = useState<MigrateMemberRow[]>([]);
  const [ordPreview, setOrdPreview] = useState<MigrateOrderRow[]>([]);

  const [invIssues, setInvIssues] = useState<PreviewIssue[]>([]);
  const [memIssues, setMemIssues] = useState<PreviewIssue[]>([]);
  const [ordIssues, setOrdIssues] = useState<PreviewIssue[]>([]);

  const [excelName, setExcelName] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [lastReport, setLastReport] = useState<string>("");
  const [lastFailures, setLastFailures] = useState<ImportFailure[]>([]);

  const storeName = stores.find((s) => s.id === storeId)?.name ?? "";

  const invIssueSet = useMemo(() => issuesToRowSet(invIssues), [invIssues]);
  const memIssueSet = useMemo(() => issuesToRowSet(memIssues), [memIssues]);
  const ordIssueSet = useMemo(() => issuesToRowSet(ordIssues), [ordIssues]);

  useEffect(() => {
    setInvPreview([]);
    setMemPreview([]);
    setOrdPreview([]);
    setInvIssues([]);
    setMemIssues([]);
    setOrdIssues([]);
    setLastReport("");
    setLastFailures([]);
  }, [dataKind]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("stores").select("id,name").order("created_at");
      const list = (data as Store[]) ?? [];
      setStores(list);
      if (!storeId && list[0]) {
        setStoreId(list[0].id);
        setCurrentStoreCookie(list[0].id);
      }
    })();
  }, [supabase, storeId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const base = validateInventoryPreview(invPreview);
      if (!storeId) {
        if (!cancelled) setInvIssues(base);
        return;
      }
      const db = await precheckInventoryDuplicates(supabase, storeId, invPreview, conflictMode);
      if (!cancelled) setInvIssues(mergePreviewIssues(base, db));
    })();
    return () => {
      cancelled = true;
    };
  }, [invPreview, storeId, conflictMode, supabase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const base = validateMemberPreview(memPreview);
      if (!storeId) {
        if (!cancelled) setMemIssues(base);
        return;
      }
      const db = await precheckMemberDuplicates(supabase, storeId, memPreview, conflictMode);
      if (!cancelled) setMemIssues(mergePreviewIssues(base, db));
    })();
    return () => {
      cancelled = true;
    };
  }, [memPreview, storeId, conflictMode, supabase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const base = validateOrderPreview(ordPreview);
      if (!storeId) {
        if (!cancelled) setOrdIssues(base);
        return;
      }
      const db = await precheckOrderDuplicates(supabase, storeId, ordPreview, conflictMode);
      if (!cancelled) setOrdIssues(mergePreviewIssues(base, db));
    })();
    return () => {
      cancelled = true;
    };
  }, [ordPreview, storeId, conflictMode, supabase]);

  const runOcrOnFiles = useCallback(async () => {
    if (!ocrFiles.length) {
      toast("请先选择或粘贴图片", "error");
      return;
    }
    setOcrBusy(true);
    setOcrText("");
    try {
      const fd = new FormData();
      for (const f of ocrFiles) {
        fd.append("files", f);
      }
      const res = await fetch("/api/migrate/ocr-text", { method: "POST", body: fd });
      const j = (await res.json().catch(() => null)) as { ok?: boolean; ocrText?: string; error?: string } | null;
      if (!res.ok || !j?.ok || typeof j.ocrText !== "string") {
        throw new Error(j?.error ?? `OCR 请求失败（${res.status}）`);
      }
      setOcrText(j.ocrText);
      toast("识别完成，可编辑原文后点击「生成预览」", "success");
    } catch (e) {
      toast(`识别失败：${String(e)}`, "error");
    } finally {
      setOcrBusy(false);
    }
  }, [ocrFiles, toast]);

  const buildPreviewFromOcr = useCallback(async () => {
    const t = ocrText.trim();
    if (!t) {
      toast("无识别文本", "error");
      return;
    }
    setParseBusy(true);
    try {
      const res = await fetch("/api/migrate/ocr-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: t, dataKind }),
      });
      const j = (await res.json().catch(() => null)) as {
        ok?: boolean;
        rows?: unknown[];
        error?: string;
      } | null;
      if (res.ok && j?.ok && Array.isArray(j.rows)) {
        if (dataKind === "inventory") setInvPreview(j.rows as MigrateInventoryRow[]);
        else if (dataKind === "member") setMemPreview(j.rows as MigrateMemberRow[]);
        else setOrdPreview(j.rows as MigrateOrderRow[]);
        toast("智能解析完成，请核对表格", "success");
        return;
      }
    } catch {
      /* fallback */
    } finally {
      setParseBusy(false);
    }
    if (dataKind === "inventory") setInvPreview(parseInventoryFromOcrText(t));
    else if (dataKind === "member") setMemPreview(parseMembersFromOcrText(t));
    else setOrdPreview(parseOrdersFromOcrText(t));
    toast("已使用后备规则生成预览（智能解析不可用或失败）", "info");
  }, [dataKind, ocrText, toast]);

  const parseExcelFile = useCallback(
    async (file: File) => {
      try {
        assertExcelFile(file);
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), "error");
        return;
      }
      const buf = await file.arrayBuffer();
      setExcelName(file.name);
      try {
        if (dataKind === "inventory") setInvPreview(parseInventoryExcel(buf));
        else if (dataKind === "member") setMemPreview(parseMemberExcel(buf));
        else setOrdPreview(parseOrderExcel(buf));
        toast("Excel 已解析，请核对预览", "success");
      } catch (e) {
        toast(`解析失败：${String(e)}`, "error");
      }
    },
    [dataKind, toast]
  );

  const exportPreviewExcel = useCallback(() => {
    const name = `Voiceila搬家预览_${dataKind}_${Date.now()}.xlsx`;
    downloadMigratePreviewWorkbook(name, dataKind, invPreview, ordPreview, memPreview);
    toast("已导出当前预览", "success");
  }, [dataKind, invPreview, memPreview, ordPreview, toast]);

  const onPasteImages = useCallback(
    (e: React.ClipboardEvent) => {
      const list = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
      if (!list.length) return;
      e.preventDefault();
      setOcrFiles((prev) => [...prev, ...list]);
      toast(`已粘贴 ${list.length} 张图片`, "success");
    },
    [toast]
  );

  const confirmImport = useCallback(async () => {
    if (!storeId) {
      toast("请选择门店", "error");
      return;
    }
    setImportBusy(true);
    setLastReport("");
    setLastFailures([]);
    try {
      if (dataKind === "inventory") {
        if (!invPreview.length) {
          toast("无预览数据", "error");
          return;
        }
        const r = await importInventory(supabase, storeId, invPreview, conflictMode, mainTab === "ocr" ? "ocr" : "excel");
        setLastReport(`成功 ${r.success} 条，失败 ${r.failures.length} 条`);
        setLastFailures(r.failures);
        toast(r.failures.length ? `部分失败：${r.failures.length} 条` : "导入完成", r.failures.length ? "info" : "success");
      } else if (dataKind === "member") {
        if (!memPreview.length) {
          toast("无预览数据", "error");
          return;
        }
        const r = await importMembers(supabase, storeId, memPreview, conflictMode, mainTab === "ocr" ? "ocr" : "excel");
        setLastReport(`成功 ${r.success} 条，失败 ${r.failures.length} 条`);
        setLastFailures(r.failures);
        toast(r.failures.length ? `部分失败：${r.failures.length} 条` : "导入完成", r.failures.length ? "info" : "success");
      } else {
        if (!ordPreview.length) {
          toast("无预览数据", "error");
          return;
        }
        const r = await importOrders(supabase, storeId, ordPreview, conflictMode, mainTab === "ocr" ? "ocr" : "excel");
        setLastReport(`成功 ${r.success} 条，失败 ${r.failures.length} 条`);
        setLastFailures(r.failures);
        toast(r.failures.length ? `部分失败：${r.failures.length} 条` : "导入完成", r.failures.length ? "info" : "success");
      }
    } finally {
      setImportBusy(false);
    }
  }, [storeId, dataKind, conflictMode, invPreview, memPreview, ordPreview, mainTab, supabase, toast]);

  return (
    <div className="space-y-5" onPaste={mainTab === "ocr" ? onPasteImages : undefined}>
      <header className="space-y-1">
        <h2 className="text-2xl font-bold text-gray-800">一键搬家</h2>
        <p className="text-sm text-gray-500">
          当前门店：<span className="font-medium text-indigo-700">{storeName || "未选择"}</span>
        </p>
      </header>

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50/50 p-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="text-xs text-gray-600">
          目标门店
          <select
            value={storeId ?? ""}
            onChange={(e) => {
              setStoreId(e.target.value);
              setCurrentStoreCookie(e.target.value);
            }}
            className="mt-1 block w-full min-w-[10rem] rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-600">
          数据类型
          <select
            value={dataKind}
            onChange={(e) => setDataKind(e.target.value as DataKind)}
            className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm"
          >
            <option value="inventory">库存</option>
            <option value="order">订单（历史档案）</option>
            <option value="member">会员</option>
          </select>
        </label>
        <label className="text-xs text-gray-600">
          重复处理
          <select
            value={conflictMode}
            onChange={(e) => setConflictMode(e.target.value as ConflictMode)}
            className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-2 py-2 text-sm"
          >
            {CONFLICT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex gap-2 border-b border-gray-200 pb-2">
        <button
          type="button"
          onClick={() => setMainTab("ocr")}
          className={`rounded-lg px-4 py-2 text-sm ${mainTab === "ocr" ? "bg-indigo-600 text-white" : "border border-gray-200 text-gray-700"}`}
        >
          图片 OCR 搬家
        </button>
        <button
          type="button"
          onClick={() => setMainTab("excel")}
          className={`rounded-lg px-4 py-2 text-sm ${mainTab === "excel" ? "bg-indigo-600 text-white" : "border border-gray-200 text-gray-700"}`}
        >
          Excel 模板搬家
        </button>
      </div>

      {mainTab === "ocr" ? (
        <section className="space-y-4">
          <p className="text-sm text-gray-600">
            支持拖拽/点击上传多张截图，或在页面内 <strong>Ctrl+V</strong> 粘贴剪贴板图片。使用本地 PaddleOCR 提取文字，通义千问按所选「数据类型」解析为表格行；失败时自动回退到规则解析。
          </p>
          <div
            className="rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/30 p-6 text-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
              setOcrFiles((p) => [...p, ...files]);
            }}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              id="ocr-files"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                setOcrFiles((p) => [...p, ...files]);
                e.target.value = "";
              }}
            />
            <label htmlFor="ocr-files" className="cursor-pointer text-sm text-indigo-700 underline">
              点击选择图片
            </label>
            <p className="mt-2 text-xs text-gray-500">已选 {ocrFiles.length} 张</p>
            {ocrFiles.length > 0 ? (
              <ul className="mt-2 max-h-24 overflow-y-auto text-left text-xs text-gray-600">
                {ocrFiles.map((f, i) => (
                  <li key={`${f.name}-${i}`}>{f.name}</li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={ocrBusy}
              onClick={() => void runOcrOnFiles()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              {ocrBusy ? "识别中…" : "开始识别（PaddleOCR）"}
            </button>
            <button type="button" onClick={() => setOcrFiles([])} className="rounded-lg border border-gray-300 px-4 py-2 text-sm">
              清空图片
            </button>
            <button
              type="button"
              disabled={parseBusy}
              onClick={() => void buildPreviewFromOcr()}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm disabled:opacity-50"
            >
              {parseBusy ? "解析中…" : "生成预览"}
            </button>
          </div>
          <label className="block text-xs text-gray-600">
            识别原文（可手工改后再点「生成预览」）
            <textarea
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              rows={6}
              className="mt-1 w-full rounded-lg border border-gray-300 p-2 font-mono text-xs"
            />
          </label>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-gray-200 p-3">
              <h4 className="font-medium text-gray-800">库存模板</h4>
              <p className="mt-1 text-xs text-gray-500">含填写说明 Sheet；导入 Sheet 表头必填项标红</p>
              <button
                type="button"
                onClick={downloadMigrateInventoryTemplate}
                className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs text-white"
              >
                下载
              </button>
            </div>
            <div className="rounded-xl border border-gray-200 p-3">
              <h4 className="font-medium text-gray-800">订单模板</h4>
              <p className="mt-1 text-xs text-gray-500">历史订单档案；必填列已标红</p>
              <button
                type="button"
                onClick={downloadMigrateOrderTemplate}
                className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs text-white"
              >
                下载
              </button>
            </div>
            <div className="rounded-xl border border-gray-200 p-3">
              <h4 className="font-medium text-gray-800">会员模板</h4>
              <p className="mt-1 text-xs text-gray-500">编号/手机必填说明；示例行</p>
              <button
                type="button"
                onClick={downloadMigrateMemberTemplate}
                className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs text-white"
              >
                下载
              </button>
            </div>
          </div>
          <div>
            <label className="text-sm text-gray-700">上传已填写的 Excel（.xlsx / .xls，≤12MB）</label>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="mt-1 block w-full text-sm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void parseExcelFile(f);
                e.target.value = "";
              }}
            />
            {excelName ? <p className="mt-1 text-xs text-gray-500">当前：{excelName}</p> : null}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-gray-800">数据预览（可改）</h3>
          <button
            type="button"
            onClick={exportPreviewExcel}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-800"
          >
            导出预览为 Excel
          </button>
        </div>
        {dataKind === "inventory" ? (
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="min-w-[800px] w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-2">类型</th>
                  <th className="p-2">名称</th>
                  <th className="p-2">条码</th>
                  <th className="p-2">颜色</th>
                  <th className="p-2">尺码</th>
                  <th className="p-2">数量</th>
                  <th className="p-2">成本</th>
                  <th className="p-2">售价</th>
                  <th className="p-2 min-w-[8rem]">校验</th>
                </tr>
              </thead>
              <tbody>
                {invPreview.map((r, i) => (
                  <tr key={i} className={`border-t border-gray-100 ${invIssueSet.has(i) ? "bg-red-50" : ""}`}>
                    <td className="p-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={r.product_type_name}
                        onChange={(e) =>
                          setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, product_type_name: e.target.value } : x)))
                        }
                      />
                    </td>
                    <td className="p-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={r.style}
                        onChange={(e) => setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, style: e.target.value } : x)))}
                      />
                    </td>
                    <td className="p-1">
                      <input
                        className="w-full rounded border px-1 py-0.5 font-mono"
                        value={r.product_code}
                        onChange={(e) =>
                          setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, product_code: e.target.value } : x)))
                        }
                      />
                    </td>
                    <td className="p-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={r.color}
                        onChange={(e) => setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))}
                      />
                    </td>
                    <td className="p-1">
                      <input
                        className="w-full rounded border px-1 py-0.5"
                        value={r.size}
                        onChange={(e) => setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, size: e.target.value } : x)))}
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        className="w-16 rounded border px-1 py-0.5"
                        value={r.quantity}
                        onChange={(e) =>
                          setInvPreview((rows) =>
                            rows.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) } : x))
                          )
                        }
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        className="w-20 rounded border px-1 py-0.5"
                        value={r.cost_price}
                        onChange={(e) =>
                          setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, cost_price: parseFloat(e.target.value) || 0 } : x)))
                        }
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        className="w-20 rounded border px-1 py-0.5"
                        value={r.sale_price}
                        onChange={(e) =>
                          setInvPreview((rows) => rows.map((x, j) => (j === i ? { ...x, sale_price: parseFloat(e.target.value) || 0 } : x)))
                        }
                      />
                    </td>
                    <td className="p-1 align-top text-[10px] text-red-700">{issueMessageForRow(invIssues, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {invPreview.length === 0 ? <p className="p-4 text-center text-sm text-gray-500">暂无行</p> : null}
          </div>
        ) : dataKind === "member" ? (
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="min-w-[920px] w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-2">编号</th>
                  <th className="p-2">姓名</th>
                  <th className="p-2">手机</th>
                  <th className="p-2">性别</th>
                  <th className="p-2">生日</th>
                  <th className="p-2">等级</th>
                  <th className="p-2">余额</th>
                  <th className="p-2">积分</th>
                  <th className="p-2 min-w-[8rem]">校验</th>
                </tr>
              </thead>
              <tbody>
                {memPreview.map((r, i) => (
                  <tr key={i} className={`border-t border-gray-100 ${memIssueSet.has(i) ? "bg-red-50" : ""}`}>
                    {(["member_no", "name", "phone", "gender", "birthday", "level", "balance", "points_balance"] as const).map((k) => (
                      <td key={k} className="p-1">
                        <input
                          className="w-full rounded border px-1 py-0.5"
                          type={k === "balance" || k === "points_balance" ? "number" : "text"}
                          value={k === "points_balance" ? r.points_balance : k === "balance" ? r.balance : (r[k] as string | number)}
                          onChange={(e) => {
                            const v = e.target.value;
                            setMemPreview((rows) =>
                              rows.map((x, j) => {
                                if (j !== i) return x;
                                if (k === "balance") return { ...x, balance: parseFloat(v) || 0 };
                                if (k === "points_balance") return { ...x, points_balance: parseInt(v, 10) || 0 };
                                return { ...x, [k]: v };
                              })
                            );
                          }}
                        />
                      </td>
                    ))}
                    <td className="p-1 align-top text-[10px] text-red-700">{issueMessageForRow(memIssues, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {memPreview.length === 0 ? <p className="p-4 text-center text-sm text-gray-500">暂无行</p> : null}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200">
            <table className="min-w-[880px] w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="p-2">订单号</th>
                  <th className="p-2">客户</th>
                  <th className="p-2">明细</th>
                  <th className="p-2">金额</th>
                  <th className="p-2">支付</th>
                  <th className="p-2">时间</th>
                  <th className="p-2 min-w-[8rem]">校验</th>
                </tr>
              </thead>
              <tbody>
                {ordPreview.map((r, i) => (
                  <tr key={i} className={`border-t border-gray-100 ${ordIssueSet.has(i) ? "bg-red-50" : ""}`}>
                    {(["order_no", "customer_name", "line_summary", "total_amount", "pay_method", "order_time"] as const).map((k) => (
                      <td key={k} className="p-1">
                        <input
                          className="w-full rounded border px-1 py-0.5"
                          type={k === "total_amount" ? "number" : "text"}
                          value={k === "total_amount" ? r.total_amount : (r[k] as string)}
                          onChange={(e) => {
                            const v = e.target.value;
                            setOrdPreview((rows) =>
                              rows.map((x, j) => {
                                if (j !== i) return x;
                                if (k === "total_amount") return { ...x, total_amount: parseFloat(v) || 0 };
                                return { ...x, [k]: v };
                              })
                            );
                          }}
                        />
                      </td>
                    ))}
                    <td className="p-1 align-top text-[10px] text-red-700">{issueMessageForRow(ordIssues, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ordPreview.length === 0 ? <p className="p-4 text-center text-sm text-gray-500">暂无行</p> : null}
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={importBusy}
          onClick={() => void confirmImport()}
          className="rounded-lg bg-green-600 px-5 py-2 text-sm text-white disabled:opacity-50"
        >
          {importBusy ? "导入中…" : "确认导入"}
        </button>
        {lastReport ? <span className="self-center text-sm text-gray-700">{lastReport}</span> : null}
      </div>

      {lastFailures.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs">
          <p className="font-medium text-amber-900">失败明细（前 30 条）</p>
          <ul className="mt-2 max-h-48 list-inside list-disc space-y-1 overflow-y-auto text-gray-800">
            {lastFailures.slice(0, 30).map((f, i) => (
              <li key={i}>
                第 {f.row} 行：{f.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-xs text-gray-500">
        首次使用请在本地 PostgreSQL 执行 <code className="rounded bg-gray-100 px-1">postgres/voiceila-init.sql</code>{" "}
        创建导入日志表。导入历史可在「系统设置 → 搬家记录」查看完整报告与失败明细。
      </p>
    </div>
  );
}
