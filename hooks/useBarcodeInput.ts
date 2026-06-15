"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";

export const BARCODE_SCAN_ERRORS = {
  notFound: (code: string) => `未找到条码/货号「${code}」对应商品`,
  noCameraSupport: "当前浏览器不支持摄像头条码识别，请使用扫码枪或手动输入条码",
  noBarcodeDetector: "当前浏览器不支持 BarcodeDetector",
  cameraDenied: "无法打开摄像头，请检查权限或使用手机浏览器重试",
} as const;

type UseBarcodeInputOptions = {
  onScan: (code: string) => void | Promise<void>;
  disabled?: boolean;
};

export function useBarcodeInput({ onScan, disabled }: UseBarcodeInputOptions) {
  const [value, setValue] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [error, setError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const cameraActiveRef = useRef(false);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const stopCamera = useCallback(() => {
    cameraActiveRef.current = false;
    if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
    scanRafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  }, []);

  const submitValue = useCallback(async () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    setError("");
    setValue("");
    await onScanRef.current(trimmed);
  }, [value, disabled]);

  const startCamera = useCallback(async () => {
    if (disabled) return;
    if (!("BarcodeDetector" in window)) {
      setError(BARCODE_SCAN_ERRORS.noCameraSupport);
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      cameraActiveRef.current = true;
      type BarcodeDetectorClass = new (opts: { formats: string[] }) => {
        detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
      };
      const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
      if (!BD) {
        setError(BARCODE_SCAN_ERRORS.noBarcodeDetector);
        stopCamera();
        return;
      }
      const detector = new BD({
        formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code"],
      });
      const tick = async () => {
        if (!videoRef.current || !cameraActiveRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0) {
            await onScanRef.current(codes[0].rawValue);
            stopCamera();
            return;
          }
        } catch {
          /* ignore frame errors */
        }
        scanRafRef.current = requestAnimationFrame(tick);
      };
      scanRafRef.current = requestAnimationFrame(tick);
    } catch {
      setError(BARCODE_SCAN_ERRORS.cameraDenied);
    }
  }, [disabled, stopCamera]);

  const toggleCamera = useCallback(() => {
    if (cameraOn) stopCamera();
    else void startCamera();
  }, [cameraOn, startCamera, stopCamera]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void submitValue();
      }
    },
    [submitValue]
  );

  useEffect(() => {
    return () => {
      if (scanRafRef.current) cancelAnimationFrame(scanRafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return {
    value,
    setValue,
    error,
    setError,
    cameraOn,
    videoRef,
    startCamera,
    stopCamera,
    toggleCamera,
    submitValue,
    handleKeyDown,
  };
}
