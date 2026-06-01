"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie } from "@/lib/store-session";
import {
  exportDictJson,
  importDictJson,
  sortDictItems,
  stringifyOptionPool,
  type InboundDictControlType,
  type InboundDictDataType,
  type InboundFieldDictItem,
} from "@/lib/inbound-field-dict";
import { loadInboundFieldDict, saveInboundFieldDict } from "@/lib/inbound-dict-db";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

export function InboundDictSettings() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [storeId, setStoreId] = useState<string | null>(() => getCurrentStoreCookie());
  const [items, setItems] = useState<InboundFieldDictItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const rows = await loadInboundFieldDict(supabase, storeId);
      setItems(rows);
    } catch (e) {
      toast(e instanceof Error ? e.message : "加载失败", "error");
    } finally {
      setLoading(false);
    }
  }, [storeId, supabase, toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleSave() {
    if (!storeId) {
      toast("请先选择门店", "error");
      return;
    }
    setSaving(true);
    try {
      await saveInboundFieldDict(supabase, storeId, items);
      toast("字典配置已保存", "success");
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  function updateItem(index: number, patch: Partial<InboundFieldDictItem>) {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function moveItem(index: number, dir: -1 | 1) {
    const next = index + dir;
    if (next < 0 || next >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const a = copy[index]!;
      const b = copy[next]!;
      const orderA = a.sort_order;
      a.sort_order = b.sort_order;
      b.sort_order = orderA;
      [copy[index], copy[next]] = [b, a];
      return sortDictItems(copy);
    });
  }

  function addRow() {
    if (!storeId) return;
    const key = `field_${items.length + 1}`;
    setItems((prev) => [
      ...prev,
      {
        id: `new-${key}`,
        store_id: storeId,
        sort_order: prev.length + 1,
        field_key: key,
        field_label: "新字段",
        control_type: "input",
        default_value: "",
        option_pool: "",
        data_type: "text",
      },
    ]);
  }

  function removeRow(index: number) {
    setItems((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.map((row, i) => ({ ...row, sort_order: i + 1 }));
    });
  }

  function exportJson() {
    const blob = new Blob([exportDictJson(items)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inbound-dict-${storeId ?? "store"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJson(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (!storeId) return;
        const idMap = new Map(items.map((i) => [i.field_key, i.id]));
        const imported = importDictJson(storeId, String(reader.result), idMap);
        setItems(sortDictItems(imported));
        toast("已导入，请保存生效", "success");
      } catch (e) {
        toast(e instanceof Error ? e.message : "导入失败", "error");
      }
    };
    reader.readAsText(file);
  }

  if (!storeId) {
    return <p className="text-sm text-amber-800">请先在顶部选择门店后再配置字典。</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        路径：系统设置 → 字典配置 → 商品入库。序号决定入库页字段从上到下顺序；入库成功后会自动把新录入值追加到可选值池。
      </p>
      {loading ? (
        <p className="text-sm text-gray-500">加载中…</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-gray-50 text-xs text-gray-600">
              <tr>
                <th className="p-2">序号</th>
                <th className="p-2">字段标识</th>
                <th className="p-2">字段名称</th>
                <th className="p-2">控件类型</th>
                <th className="p-2">默认值</th>
                <th className="p-2">可选值池</th>
                <th className="p-2">数据类型</th>
                <th className="p-2">操作</th>
              </tr>
            </thead>
            <tbody>
              {sortDictItems(items).map((row, index) => (
                <tr key={row.id} className="border-t border-gray-100">
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <span>{row.sort_order}</span>
                      <button type="button" className="text-xs text-indigo-600" onClick={() => moveItem(index, -1)}>
                        ↑
                      </button>
                      <button type="button" className="text-xs text-indigo-600" onClick={() => moveItem(index, 1)}>
                        ↓
                      </button>
                    </div>
                  </td>
                  <td className="p-2">
                    <input
                      value={row.field_key}
                      onChange={(e) => updateItem(index, { field_key: e.target.value })}
                      className="w-24 rounded border px-1 py-0.5 text-xs"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      value={row.field_label}
                      onChange={(e) => updateItem(index, { field_label: e.target.value })}
                      className="w-28 rounded border px-1 py-0.5 text-xs"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={row.control_type}
                      disabled={row.field_key === "barcode" || row.field_key === "image"}
                      onChange={(e) =>
                        updateItem(index, { control_type: e.target.value as InboundDictControlType })
                      }
                      className="rounded border px-1 py-0.5 text-xs"
                    >
                      <option value="combobox">可录入选框</option>
                      <option value="input">输入框</option>
                      <option value="image">图片</option>
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      value={row.default_value}
                      disabled={row.data_type === "image"}
                      onChange={(e) => updateItem(index, { default_value: e.target.value })}
                      className="w-20 rounded border px-1 py-0.5 text-xs disabled:bg-gray-100"
                    />
                  </td>
                  <td className="p-2">
                    <input
                      value={row.option_pool}
                      disabled={row.control_type !== "combobox"}
                      onChange={(e) => updateItem(index, { option_pool: e.target.value })}
                      className="min-w-[160px] rounded border px-1 py-0.5 text-xs disabled:bg-gray-100"
                      placeholder="逗号分隔"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={row.data_type}
                      disabled={row.field_key === "image" || row.field_key === "barcode"}
                      onChange={(e) =>
                        updateItem(index, { data_type: e.target.value as InboundDictDataType })
                      }
                      className="rounded border px-1 py-0.5 text-xs disabled:bg-gray-100"
                    >
                      <option value="text">文本</option>
                      <option value="number">数字</option>
                      <option value="image">图片</option>
                    </select>
                  </td>
                  <td className="p-2">
                    <button type="button" className="text-xs text-red-600" onClick={() => removeRow(index)}>
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={addRow} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm">
          新增配置项
        </button>
        <button type="button" onClick={exportJson} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm">
          导出 JSON
        </button>
        <label className="cursor-pointer rounded-lg border border-gray-300 px-3 py-1.5 text-sm">
          导入 JSON
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importJson(f);
            }}
          />
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white disabled:opacity-50"
        >
          {saving ? "保存中…" : "保存配置"}
        </button>
      </div>
      <p className="text-xs text-gray-500">可选值池示例：{stringifyOptionPool(["花灰", "黑色", "白色"])}</p>
    </div>
  );
}
