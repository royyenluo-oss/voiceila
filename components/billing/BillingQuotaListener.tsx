"use client";

import { useEffect, useState } from "react";
import { BillingUpgradeModal } from "@/components/billing/BillingUpgradeModal";
import "@/app/(protected)/settings/billing/billing-page.css";

export function BillingQuotaListener() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | undefined>();

  useEffect(() => {
    const onQuota = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string }>).detail;
      setMessage(detail?.message);
      setOpen(true);
    };
    window.addEventListener("voiceila:quota-exceeded", onQuota);
    return () => window.removeEventListener("voiceila:quota-exceeded", onQuota);
  }, []);

  return <BillingUpgradeModal open={open} message={message} onClose={() => setOpen(false)} />;
}
