"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import "./settings-page-h5.css";

type RowProps = {
  label: string;
  value?: string;
  onClick?: () => void;
};

function SettingsRow({ label, value, onClick }: RowProps) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className="settings-h5__row" onClick={onClick}>
      <span className="settings-h5__row-label">{label}</span>
      <span className="settings-h5__row-right">
        {value ? <span className="settings-h5__row-value">{value}</span> : null}
        <span className="settings-h5__chevron" aria-hidden />
      </span>
    </Tag>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-h5__section">
      <h2 className="settings-h5__section-title">{title}</h2>
      <div className="settings-h5__card">{children}</div>
    </section>
  );
}

type Props = {
  displayName: string;
  shopName: string;
  industryLabel: string;
  address: string;
  templateCount: number;
  sizeCount: number;
  categoryCount: number;
  appVersion: string;
  onOpenShop?: () => void;
  onOpenTemplates?: () => void;
  onOpenSizes?: () => void;
  onOpenCategories?: () => void;
  onLogout: () => void;
};

function avatarChar(name: string) {
  const t = name.trim();
  return t ? t.slice(0, 1) : "商";
}

export function SettingsPageH5({
  displayName,
  shopName,
  industryLabel,
  address,
  templateCount,
  sizeCount,
  categoryCount,
  appVersion,
  onOpenShop,
  onOpenTemplates,
  onOpenSizes,
  onOpenCategories,
  onLogout,
}: Props) {
  const router = useRouter();

  return (
    <div className="settings-h5 md:hidden">
      <button type="button" className="settings-h5__profile" onClick={onOpenShop}>
        <span className="settings-h5__avatar">{avatarChar(displayName)}</span>
        <span className="settings-h5__profile-body">
          <strong className="settings-h5__profile-name">{displayName || "商户用户"}</strong>
          <span className="settings-h5__profile-shop">{shopName || "未设置店铺"}</span>
        </span>
        <span className="settings-h5__chevron settings-h5__chevron--muted" aria-hidden />
      </button>

      <Section title="店铺">
        <SettingsRow label="店铺名称" value={shopName || "未设置"} onClick={onOpenShop} />
        <SettingsRow label="行业类型" value={industryLabel || "未设置"} onClick={onOpenShop} />
        <SettingsRow label="店铺地址" value={address || "未设置"} onClick={onOpenShop} />
      </Section>

      <Section title="商品设置">
        <SettingsRow
          label="商品模板"
          value={templateCount > 0 ? `${templateCount}个模板` : "暂无模板"}
          onClick={onOpenTemplates}
        />
        <SettingsRow
          label="尺码表管理"
          value={sizeCount > 0 ? `${sizeCount}个尺码` : undefined}
          onClick={onOpenSizes}
        />
        <SettingsRow
          label="分类管理"
          value={categoryCount > 0 ? `${categoryCount}个分类` : "暂无分类"}
          onClick={onOpenCategories}
        />
      </Section>

      <Section title="其他">
        <SettingsRow label="关于 Voiceila" value={`v${appVersion}`} onClick={() => router.push("/terms")} />
        <SettingsRow label="帮助与反馈" onClick={() => router.push("/privacy")} />
      </Section>

      <button type="button" className="settings-h5__logout" onClick={onLogout}>
        退出登录
      </button>
    </div>
  );
}
