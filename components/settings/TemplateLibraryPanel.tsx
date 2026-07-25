"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie } from "@/lib/store-session";
import { loadInboundFieldDict, saveInboundFieldDict } from "@/lib/inbound-dict-db";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { normalizeIndustryCode } from "@/lib/industry/field-packs";
import {
  buildDictFromSelectedKeys,
  listTemplateChips,
  toggleTemplateKey,
} from "@/lib/industry/template-selection";
import "./template-library.css";

type Props = {
  /** 店铺已选行业：决定可选字段库，不可在此切换行业 */
  industryCode?: string | null;
  onCancel?: () => void;
  variant?: "h5" | "pc";
  /** H5 二级页已有顶栏时隐藏内标题 */
  hideHeader?: boolean;
  /** 外部触发「新增自定义」时挂到顶栏 */
  customOpenSignal?: number;
};

export function TemplateLibraryPanel({
  industryCode,
  onCancel,
  variant = "h5",
  hideHeader = false,
  customOpenSignal = 0,
}: Props) {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [storeId, setStoreId] = useState<string | null>(() => getCurrentStoreCookie());
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const packCode = normalizeIndustryCode(industryCode);
  const [customOpen, setCustomOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState("");
  const [labelOverrides, setLabelOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    setStoreId(getCurrentStoreCookie());
  }, []);

  useEffect(() => {
    if (customOpenSignal > 0) setCustomOpen(true);
  }, [customOpenSignal]);

  const refresh = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    try {
      const rows = await loadInboundFieldDict(supabase, storeId);
      setSelectedKeys(rows.map((r) => r.field_key));
      const map: Record<string, string> = {};
      for (const r of rows) {
        if (r.field_key.startsWith("custom_")) map[r.field_key] = r.field_label;
      }
      setLabelOverrides(map);
    } catch (e) {
      toast(e instanceof Error ? e.message : "加载失败", "error");
    } finally {
      setLoading(false);
    }
  }, [storeId, supabase, toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const chips = useMemo(() => {
    const base = listTemplateChips(packCode, selectedKeys);
    return base.map((c) => (labelOverrides[c.key] ? { ...c, label: labelOverrides[c.key]! } : c));
  }, [packCode, selectedKeys, labelOverrides]);

  const lockedChips = chips.filter((c) => c.locked);
  const optionalChips = chips.filter((c) => !c.locked);

  async function handleSave() {
    if (!storeId) {
      toast("请先选择门店", "error");
      return;
    }
    setSaving(true);
    try {
      let sessionOverrides: Record<string, string> = {};
      try {
        sessionOverrides = JSON.parse(sessionStorage.getItem("voiceila_custom_field_labels") || "{}") as Record<
          string,
          string
        >;
      } catch {
        sessionOverrides = {};
      }
      const overrides = { ...labelOverrides, ...sessionOverrides };
      const items = buildDictFromSelectedKeys(storeId, packCode, selectedKeys, overrides);
      await saveInboundFieldDict(supabase, storeId, items);
      toast("模板已保存", "success");
      await refresh();
      onCancel?.();
    } catch (e) {
      toast(e instanceof Error ? e.message : "保存失败", "error");
    } finally {
      setSaving(false);
    }
  }

  function addCustomField() {
    const label = customLabel.trim();
    if (!label) {
      toast("请输入字段名称", "error");
      return;
    }
    const key = `custom_${Date.now().toString(36)}`;
    setSelectedKeys((prev) => [...prev, key]);
    setLabelOverrides((prev) => ({ ...prev, [key]: label }));
    try {
      const map = JSON.parse(sessionStorage.getItem("voiceila_custom_field_labels") || "{}") as Record<
        string,
        string
      >;
      map[key] = label;
      sessionStorage.setItem("voiceila_custom_field_labels", JSON.stringify(map));
    } catch {
      /* ignore */
    }
    setCustomLabel("");
    setCustomOpen(false);
    toast("已添加自定义字段，保存后生效", "success");
  }

  if (!storeId) {
    return <p className="tpl-lib__hint">请先选择门店后再配置商品模板。</p>;
  }

  return (
    <div className={`tpl-lib tpl-lib--${variant}${hideHeader ? " tpl-lib--embedded" : ""}`}>
      {!hideHeader ? (
        <header className="tpl-lib__header">
          <h1 className="tpl-lib__title">模板库</h1>
          <button type="button" className="tpl-lib__add" onClick={() => setCustomOpen((v) => !v)}>
            新增
          </button>
        </header>
      ) : null}

      {loading ? (
        <p className="tpl-lib__hint">加载中…</p>
      ) : (
        <>
          <section className="tpl-lib__section">
            <p className="tpl-lib__section-label">固定字段（不可移除）</p>
            <div className="tpl-lib__grid tpl-lib__grid--fixed">
              {lockedChips.map((c) => (
                <span key={c.key} className="tpl-lib__chip is-locked is-selected">
                  {c.label}
                </span>
              ))}
            </div>
          </section>

          <section className="tpl-lib__section">
            <p className="tpl-lib__section-label">可选字段（点击添加/取消）</p>
            <div className="tpl-lib__grid">
              {optionalChips.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  className={`tpl-lib__chip${c.selected ? " is-selected" : ""}`}
                  onClick={() => setSelectedKeys((prev) => toggleTemplateKey(prev, c.key))}
                >
                  {c.label}
                  {c.selected ? <span className="tpl-lib__check" aria-hidden /> : null}
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {customOpen ? (
        <section className="tpl-lib__custom">
          <p className="tpl-lib__section-label">新增自定义字段</p>
          <input
            className="tpl-lib__input"
            placeholder="请输入字段名称"
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
          />
          <button type="button" className="tpl-lib__btn-primary tpl-lib__btn-primary--block" onClick={addCustomField}>
            添加到模板
          </button>
        </section>
      ) : null}

      <footer className="tpl-lib__footer">
        <button type="button" className="tpl-lib__btn-cancel" onClick={() => onCancel?.()} disabled={saving}>
          取消
        </button>
        <button
          type="button"
          className="tpl-lib__btn-primary"
          onClick={() => void handleSave()}
          disabled={saving || loading}
        >
          {saving ? "保存中…" : "保存"}
        </button>
      </footer>
    </div>
  );
}
