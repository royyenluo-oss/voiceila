"use client";

export type MemberMobileRow = {
  id: string;
  store_id: string;
  member_no: string;
  name: string | null;
  phone: string | null;
  level: string | null;
  balance: number;
  points_balance: number;
  registration_source: string | null;
  inviter_member_id: string | null;
  created_at: string;
  birthday: string | null;
  last_purchase_at: string | null;
};

type Props = {
  rows: MemberMobileRow[];
  tagNames: Record<string, string[]>;
  loading: boolean;
  onEdit: (m: MemberMobileRow) => void;
  onPoints: (m: MemberMobileRow) => void;
  onBalance: (m: MemberMobileRow) => void;
  onHistory: (m: MemberMobileRow) => void;
};

export function MemberMobileList({ rows, tagNames, loading, onEdit, onPoints, onBalance, onHistory }: Props) {
  if (loading) {
    return <p className="px-3 py-6 text-center text-sm text-gray-500">加载中…</p>;
  }
  if (rows.length === 0) {
    return <p className="px-3 py-6 text-center text-sm text-gray-500">暂无会员</p>;
  }

  return (
    <div className="merchant-mobile-list px-3 pb-2">
      {rows.map((m) => (
        <article key={m.id} className="merchant-mobile-card">
          <div className="merchant-mobile-card__head">
            <div className="min-w-0 flex-1">
              <p className="merchant-mobile-card__title">{m.name?.trim() || "未命名"}</p>
              <p className="merchant-mobile-card__meta">{m.phone ?? m.member_no}</p>
            </div>
            <span className="merchant-tag">{m.level ?? "普通"}</span>
          </div>
          <div className="merchant-mobile-card__row">
            <span>积分 {m.points_balance}</span>
            <span className="merchant-mobile-card__amount">余额 ¥{Number(m.balance).toFixed(2)}</span>
          </div>
          {(tagNames[m.id] ?? []).length > 0 ? (
            <div className="flex flex-wrap gap-1 pb-1">
              {(tagNames[m.id] ?? []).map((t) => (
                <span key={t} className="rounded bg-[#eef2ff] px-1.5 py-0.5 text-[10px] text-indigo-800">
                  {t}
                </span>
              ))}
            </div>
          ) : null}
          <div className="merchant-mobile-card__actions">
            <button type="button" onClick={() => onEdit(m)} className="merchant-btn-ghost">
              编辑
            </button>
            <button type="button" onClick={() => onPoints(m)} className="merchant-btn-ghost">
              积分
            </button>
            <button type="button" onClick={() => onBalance(m)} className="merchant-btn-ghost">
              储值
            </button>
            <button type="button" onClick={() => onHistory(m)} className="merchant-btn-ghost">
              流水
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
