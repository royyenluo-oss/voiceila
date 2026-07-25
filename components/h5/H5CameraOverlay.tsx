"use client";

import { useRef } from "react";
import type { RefObject } from "react";
import type { H5CameraMode } from "@/hooks/useH5CameraScanner";
import "./h5-camera.css";

type Props = {
  open: boolean;
  mode: H5CameraMode;
  videoRef: RefObject<HTMLVideoElement | null>;
  albumPreview: string | null;
  capturedPreview: string | null;
  onClose: () => void;
  onSwitchMode: (mode: H5CameraMode) => void;
  onCapture: () => void;
  onConfirmCapture: () => void;
  onDiscardCapture: () => void;
  onAlbumPick: (file: File) => void;
};

export function H5CameraOverlay({
  open,
  mode,
  videoRef,
  albumPreview,
  capturedPreview,
  onClose,
  onSwitchMode,
  onCapture,
  onConfirmCapture,
  onDiscardCapture,
  onAlbumPick,
}: Props) {
  const albumInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  if (capturedPreview) {
    return (
      <div className="h5-camera h5-camera--preview">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={capturedPreview} alt="" className="h5-camera__preview-img" />
        <div className="h5-camera__preview-actions">
          <button type="button" className="h5-camera__preview-btn h5-camera__preview-btn--cancel" onClick={onDiscardCapture} aria-label="重拍">
            ×
          </button>
          <button type="button" className="h5-camera__preview-btn h5-camera__preview-btn--confirm" onClick={onConfirmCapture} aria-label="确认识别">
            ✓
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h5-camera">
      <video ref={videoRef} className="h5-camera__video" playsInline muted autoPlay />

      <div className="h5-camera__ui">
        <div className="h5-camera__top">
          <button type="button" className="h5-camera__close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="h5-camera__center">
          <div className={`h5-camera__frame ${mode === "scan" ? "h5-camera__frame--scan" : "h5-camera__frame--photo"}`}>
            {mode === "scan" ? (
              <>
                <span className="h5-camera__corner h5-camera__corner--tl" />
                <span className="h5-camera__corner h5-camera__corner--tr" />
                <span className="h5-camera__corner h5-camera__corner--bl" />
                <span className="h5-camera__corner h5-camera__corner--br" />
                <div className="h5-camera__beam-wrap">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/h5-mine/scan-beam.png" alt="" className="h5-camera__beam" />
                </div>
              </>
            ) : null}
          </div>
          {mode === "scan" ? <p className="h5-camera__hint">对准条码/二维码，自动识别</p> : null}
        </div>

        <div className="h5-camera__controls">
          <div className="h5-camera__controls-row">
            <div className="h5-camera__side-spacer" />

            {mode === "photo" ? (
              <button type="button" className="h5-camera__shutter" onClick={onCapture} aria-label="拍照">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/h5-order/shutter-button.png" alt="" />
              </button>
            ) : (
              <div className="h5-camera__shutter-spacer" />
            )}

            <button
              type="button"
              className="h5-camera__album"
              onClick={() => albumInputRef.current?.click()}
              aria-label="相册"
            >
              {albumPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={albumPreview} alt="" className="h5-camera__album-thumb" />
              ) : (
                <span className="h5-camera__album-placeholder" />
              )}
              <span className="h5-camera__album-label">相册</span>
            </button>
          </div>

          <div className="h5-camera__mode-tabs">
            <button
              type="button"
              className={`h5-camera__mode-tab ${mode === "scan" ? "h5-camera__mode-tab--active" : ""}`}
              onClick={() => onSwitchMode("scan")}
            >
              扫一扫
            </button>
            <button
              type="button"
              className={`h5-camera__mode-tab ${mode === "photo" ? "h5-camera__mode-tab--active" : ""}`}
              onClick={() => onSwitchMode("photo")}
            >
              拍照
            </button>
          </div>
        </div>
      </div>

      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onAlbumPick(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
