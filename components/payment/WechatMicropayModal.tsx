"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBarcodeInput } from "@/hooks/useBarcodeInput";
import { isWechatAuthCode } from "@/lib/wechat-pay/auth-code";

type Props = {
  open: boolean;
  amountYuan: number;
  loading?: boolean;
  onClose: () => void;
  onSubmit: (authCode: string) => void | Promise<void>;
};

export function WechatMicropayModal({ open, amountYuan, loading, onClose, onSubmit }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [localError, setLocalError] = useState("");

  const handleScan = useCallback(
    async (code: string) => {
      const trimmed = code.trim();
      if (!isWechatAuthCode(trimmed)) {
        setLocalError("请扫描顾客微信付款码（18位数字）");
        return;
      }
      setLocalError("");
      await onSubmit(trimmed);
    },
    [onSubmit]
  );

  const scan = useBarcodeInput({
    onScan: handleScan,
    disabled: loading,
  });

  useEffect(() => {
    if (open) {
      setLocalError("");
      scan.setError("");
      scan.setValue("");
      const t = window.setTimeout(() => inputRef.current?.focus(), 100);
      return () => window.clearTimeout(t);
    }
    scan.stopCamera();
    return undefined;
  }, [open]);

  if (!open) return null;

  const displayError = localError || scan.error;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">微信收款</h3>
            <p className="mt-1 text-sm text-slate-500">
              请让顾客打开微信付款码，使用扫码枪或摄像头扫描
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="rounded-xl bg-indigo-50 px-4 py-3 text-center">
          <p className="text-xs text-indigo-700">本次收款金额</p>
          <p className="text-3xl font-bold text-[#6366f1]">¥{amountYuan.toFixed(2)}</p>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block text-sm text-slate-700">
            扫码枪 / 手动输入付款码
            <input
              ref={inputRef}
              value={scan.value}
              onChange={(e) => scan.setValue(e.target.value)}
              onKeyDown={scan.handleKeyDown}
              disabled={loading}
              placeholder="扫描后自动提交，或输入 18 位付款码回车"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
              autoComplete="off"
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void scan.submitValue()}
              disabled={loading || !scan.value.trim()}
              className="rounded-lg bg-[#6366f1] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {loading ? "收款中…" : "确认付款码"}
            </button>
            <button
              type="button"
              onClick={scan.toggleCamera}
              disabled={loading}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              {scan.cameraOn ? "关闭摄像头" : "打开摄像头扫码"}
            </button>
          </div>

          {scan.cameraOn ? (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-black">
              <video ref={scan.videoRef} className="h-48 w-full object-cover" playsInline muted />
            </div>
          ) : null}

          {displayError ? <p className="text-sm text-red-600">{displayError}</p> : null}
          {loading ? <p className="text-sm text-slate-500">正在向微信发起收款，请稍候…</p> : null}
        </div>
      </div>
    </div>
  );
}
