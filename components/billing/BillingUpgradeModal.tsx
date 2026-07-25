"use client";

import { useRouter } from "next/navigation";

type Props = {
  open: boolean;
  title?: string;
  message?: string;
  onClose: () => void;
};

export function BillingUpgradeModal({
  open,
  title = "本月额度已用完",
  message = "升级财富版或 AI 智盈版，继续拍照入库、开单与 AI 助手。输入/扫码开单仍然免费不限次。",
  onClose,
}: Props) {
  const router = useRouter();
  if (!open) return null;
  return (
    <div className="billing-upgrade-modal" role="dialog" aria-modal="true">
      <div className="billing-upgrade-modal__card">
        <h3 className="billing-upgrade-modal__title">{title}</h3>
        <p className="billing-upgrade-modal__desc">{message}</p>
        <div className="billing-upgrade-modal__actions">
          <button
            type="button"
            className="billing-upgrade-modal__primary"
            onClick={() => {
              onClose();
              router.push("/settings/billing");
            }}
          >
            立即升级
          </button>
          <button type="button" className="billing-upgrade-modal__secondary" onClick={onClose}>
            稍后再说
          </button>
        </div>
      </div>
    </div>
  );
}
