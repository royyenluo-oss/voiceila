"use client";

import { detectBarcodeFromBlob } from "@/lib/h5/detect-barcode-from-blob";
import { useCallback, useEffect, useRef, useState } from "react";

export type H5CameraMode = "scan" | "photo";

type Options = {
  onBarcode?: (code: string) => void;
  onPhoto?: (blob: Blob) => void;
  onError?: (message: string) => void;
};

const SCAN_INTERVAL_MS = 280;

export function useH5CameraScanner({ onBarcode, onPhoto, onError }: Options) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<H5CameraMode>("scan");
  const [cameraReady, setCameraReady] = useState(false);
  const [albumPreview, setAlbumPreview] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const scanningRef = useRef(false);
  const activeRef = useRef(false);
  const capturedBlobRef = useRef<Blob | null>(null);
  const onBarcodeRef = useRef(onBarcode);
  const onPhotoRef = useRef(onPhoto);
  const onErrorRef = useRef(onError);
  onBarcodeRef.current = onBarcode;
  onPhotoRef.current = onPhoto;
  onErrorRef.current = onError;

  const clearCapturedPreview = useCallback(() => {
    setCapturedPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    capturedBlobRef.current = null;
  }, []);

  const stopScanLoop = useCallback(() => {
    scanningRef.current = false;
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    setCameraReady(false);
    stopScanLoop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [stopScanLoop]);

  const close = useCallback(() => {
    stopCamera();
    clearCapturedPreview();
    setOpen(false);
  }, [clearCapturedPreview, stopCamera]);

  const startScanLoop = useCallback(() => {
    stopScanLoop();
    type BarcodeDetectorClass = new (opts: { formats: string[] }) => {
      detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
    };
    const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
    if (!BD) {
      onErrorRef.current?.("当前浏览器不支持条码识别，请换用 Chrome 或系统浏览器");
      return;
    }
    const detector = new BD({
      formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code", "upc_a", "upc_e"],
    });
    scanningRef.current = true;
    scanTimerRef.current = window.setInterval(() => {
      void (async () => {
        if (!scanningRef.current || !videoRef.current || !activeRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue?.trim()) {
            stopScanLoop();
            onBarcodeRef.current?.(codes[0].rawValue);
            close();
          }
        } catch {
          /* ignore frame errors */
        }
      })();
    }, SCAN_INTERVAL_MS);
  }, [close, stopScanLoop]);

  const startCamera = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
    }
    activeRef.current = true;
    setCameraReady(true);
  }, []);

  useEffect(() => {
    if (!open || capturedPreview) {
      if (!open) stopCamera();
      return;
    }

    let cancelled = false;
    const scrollY = window.scrollY;
    document.body.style.top = `-${scrollY}px`;
    document.body.classList.add("h5-camera-open");

    void (async () => {
      try {
        await startCamera();
        if (cancelled) return;
      } catch {
        onErrorRef.current?.("无法打开摄像头，请检查权限或使用手机浏览器重试");
        setOpen(false);
      }
    })();

    return () => {
      cancelled = true;
      document.body.classList.remove("h5-camera-open");
      document.body.style.top = "";
      window.scrollTo(0, scrollY);
      stopCamera();
    };
  }, [capturedPreview, open, startCamera, stopCamera]);

  useEffect(() => {
    if (!open || !cameraReady || mode !== "scan" || capturedPreview) {
      stopScanLoop();
      return;
    }
    startScanLoop();
    return () => stopScanLoop();
  }, [cameraReady, capturedPreview, mode, open, startScanLoop, stopScanLoop]);

  useEffect(() => {
    return () => {
      if (albumPreview) URL.revokeObjectURL(albumPreview);
      if (capturedPreview) URL.revokeObjectURL(capturedPreview);
    };
  }, [albumPreview, capturedPreview]);

  const openCamera = useCallback((initialMode: H5CameraMode = "scan") => {
    if (!("mediaDevices" in navigator)) {
      onErrorRef.current?.("当前浏览器不支持摄像头");
      return;
    }
    clearCapturedPreview();
    setMode(initialMode);
    setOpen(true);
  }, [clearCapturedPreview]);

  const switchMode = useCallback(
    (next: H5CameraMode) => {
      clearCapturedPreview();
      setMode(next);
    },
    [clearCapturedPreview]
  );

  const showCapturedPreview = useCallback((blob: Blob) => {
    stopCamera();
    capturedBlobRef.current = blob;
    setCapturedPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(blob);
    });
  }, [stopCamera]);

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) showCapturedPreview(blob);
    }, "image/jpeg", 0.92);
  }, [showCapturedPreview]);

  const discardCapture = useCallback(() => {
    clearCapturedPreview();
    void startCamera().catch(() => {
      onErrorRef.current?.("无法重新打开摄像头");
      setOpen(false);
    });
  }, [clearCapturedPreview, startCamera]);

  const confirmCapture = useCallback(() => {
    const blob = capturedBlobRef.current;
    if (!blob) return;
    void (async () => {
      const code = await detectBarcodeFromBlob(blob);
      clearCapturedPreview();
      setOpen(false);
      if (code) {
        onBarcodeRef.current?.(code);
        return;
      }
      if (mode === "photo") {
        onPhotoRef.current?.(blob);
        return;
      }
      onErrorRef.current?.("未识别到条码，请对准条码重试或切换拍照模式");
      setOpen(true);
      try {
        await startCamera();
      } catch {
        setOpen(false);
      }
    })();
  }, [clearCapturedPreview, mode, startCamera]);

  const pickAlbum = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      setAlbumPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      void (async () => {
        if (mode === "scan") {
          const code = await detectBarcodeFromBlob(file);
          if (code) {
            onBarcodeRef.current?.(code);
            close();
            return;
          }
          onErrorRef.current?.("图片中未识别到条码，请对准条码重试");
          return;
        }
        showCapturedPreview(file);
      })();
    },
    [close, mode, showCapturedPreview]
  );

  return {
    open,
    mode,
    videoRef,
    albumPreview,
    capturedPreview,
    openCamera,
    close,
    switchMode,
    capturePhoto,
    confirmCapture,
    discardCapture,
    pickAlbum,
  };
}
