"use client";

export type StocktakeLine = {
  id: string;
  inventory_item_id: string;
  system_qty: number;
  counted_qty: number | null;
  product_code: string;
  style: string;
  color: string;
  size: string;
};

type Props = {
  lines: StocktakeLine[];
  onCountChange: (lineId: string, qty: number | null) => void;
  onPersistCount: (lineId: string, qty: number) => void;
  onQuickAdd: (lineId: string) => void;
};

export function StocktakeMobileList({ lines, onCountChange, onPersistCount, onQuickAdd }: Props) {
  if (lines.length === 0) {
    return <p className="px-3 py-4 text-center text-sm text-gray-500">暂无盘点明细，请先生成或打开盘点单</p>;
  }

  const diffLines = lines.filter((l) => {
    const c = l.counted_qty ?? l.system_qty;
    return c !== l.system_qty;
  });

  return (
    <div className="merchant-mobile-list px-0 pb-2">
      {diffLines.length > 0 ? (
        <p className="mb-2 text-xs text-[#6366f1]">有 {diffLines.length} 个 SKU 与系统库存不一致</p>
      ) : null}
      {lines.map((l) => {
        const counted = l.counted_qty ?? l.system_qty;
        const diff = counted - l.system_qty;
        const hasDiff = diff !== 0;
        return (
          <article
            key={l.id}
            className={`merchant-mobile-card ${hasDiff ? "border-[#6366f1]/40 bg-[#ffffff]" : ""}`}
          >
            <div className="merchant-mobile-card__head">
              <div className="min-w-0 flex-1">
                <p className="merchant-mobile-card__title truncate">{l.style}</p>
                <p className="merchant-mobile-card__meta">
                  {l.color}/{l.size} · <span className="font-mono">{l.product_code}</span>
                </p>
              </div>
              {hasDiff ? (
                <span className={`shrink-0 text-sm font-bold ${diff > 0 ? "text-green-600" : "text-red-600"}`}>
                  {diff > 0 ? "+" : ""}
                  {diff}
                </span>
              ) : null}
            </div>
            <div className="merchant-mobile-card__row text-xs text-gray-600">
              <span>
                系统 <strong>{l.system_qty}</strong>
              </span>
              <span>
                实盘{" "}
                <input
                  type="number"
                  min={0}
                  className="w-14 rounded border border-gray-300 px-1 py-0.5 text-center"
                  value={l.counted_qty ?? ""}
                  placeholder={String(l.system_qty)}
                  onChange={(e) => {
                    const v = e.target.value === "" ? null : Math.max(0, parseInt(e.target.value, 10) || 0);
                    onCountChange(l.id, v);
                  }}
                  onBlur={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) onPersistCount(l.id, v);
                  }}
                />
              </span>
            </div>
            <div className="merchant-mobile-card__actions">
              <button type="button" onClick={() => onQuickAdd(l.id)} className="merchant-btn-ghost">
                +1 累加
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
