"use client";

import { detectBarcodeFromBlob, detectBarcodeFromVideoFrame } from "@/lib/h5/detect-barcode-from-blob";
import { playScanSuccessBeep } from "@/lib/h5/scan-beep";
import { initialScanHitState, noteScanHit, type ScanHitState } from "@/lib/h5/scan-hit";
import { useCallback, useEffect, useRef, useState } from "react";

export type H5CameraMode = "scan" | "photo";

type Options = {
  onBarcode?: (code: string) => void;
  onPhoto?: (blob: Blob) => void;
  onError?: (message: string) => void;
};

const SCAN_INTERVAL_MS = 200;
const SCAN_HIT_NEED = 2;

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
  const scanBusyRef = useRef(false);
  const activeRef = useRef(false);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitStateRef = useRef<ScanHitState>(initialScanHitState());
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
    scanBusyRef.current = false;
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

  const emitBarcode = useCallback(
    (code: string) => {
      const trimmed = code.trim();
      if (!trimmed) return;
      playScanSuccessBeep();
      stopScanLoop();
      onBarcodeRef.current?.(trimmed);
      close();
    },
    [close, stopScanLoop]
  );

  const startScanLoop = useCallback(() => {
    stopScanLoop();
    hitStateRef.current = initialScanHitState();
    if (!scratchCanvasRef.current) {
      scratchCanvasRef.current = document.createElement("canvas");
    }
    scanningRef.current = true;
    scanTimerRef.current = window.setInterval(() => {
      void (async () => {
        if (!scanningRef.current || !videoRef.current || !activeRef.current) return;
        if (scanBusyRef.current) return;
        scanBusyRef.current = true;
        try {
          const code = await detectBarcodeFromVideoFrame(videoRef.current, scratchCanvasRef.current ?? undefined);
          if (!scanningRef.current || !activeRef.current) return;
          if (!code) {
            hitStateRef.current = initialScanHitState();
            return;
          }
          const result = noteScanHit(hitStateRef.current, code, SCAN_HIT_NEED);
          hitStateRef.current = result.state;
          if (result.accepted) {
            emitBarcode(code);
          }
        } catch {
          /* ignore frame errors */
        } finally {
          scanBusyRef.current = false;
        }
      })();
    }, SCAN_INTERVAL_MS);
  }, [emitBarcode, stopScanLoop]);

  const startCamera = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.setAttribute("playsinline", "true");
      videoRef.current.muted = true;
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
        playScanSuccessBeep();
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
            playScanSuccessBeep();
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
