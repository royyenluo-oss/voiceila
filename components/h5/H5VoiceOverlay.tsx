"use client";

import "./h5-voice.css";
import type { H5VoicePhase } from "@/components/h5/H5VoiceProvider";

type Props = {
  phase: H5VoicePhase;
  level: number;
  previewText?: string;
  asrText?: string;
  liveText?: string;
  realtime?: boolean;
};

export function H5VoiceOverlay({ phase, level, previewText, asrText, liveText, realtime }: Props) {
  if (phase === "idle") return null;

  const bars = 12;
  const active = level > 0.04;

  return (
    <div className="h5-voice-overlay" role="dialog" aria-label="语音输入">
      <div className="h5-voice-overlay__panel">
        {phase === "recording" ? (
          <>
            <p className="h5-voice-overlay__hint">{realtime ? "正在听写，点击停止" : "录音中，点击停止"}</p>
            {realtime && liveText ? (
              <p className="h5-voice-overlay__preview h5-voice-overlay__preview--live">{liveText}</p>
            ) : null}
            <div className={`h5-voice-overlay__wave ${active ? "h5-voice-overlay__wave--active" : ""}`} aria-hidden>
              {Array.from({ length: bars }).map((_, i) => {
                const h = active ? 0.35 + level * (0.5 + ((i % 3) + 1) * 0.15) : 0.15;
                return (
                  <span
                    key={i}
                    className="h5-voice-overlay__bar"
                    style={{ transform: `scaleY(${Math.min(1.2, h * 2)})` }}
                  />
                );
              })}
            </div>
            <p className="h5-voice-overlay__sub">
              {realtime ? "边说边出字，说完后自动理解指令" : "最长 5 秒，到时自动识别"}
            </p>
          </>
        ) : null}

        {phase === "recognizing" ? (
          <>
            <div className="h5-voice-overlay__spinner" />
            <p className="h5-voice-overlay__hint">识别中…</p>
          </>
        ) : null}

        {phase === "preview" ? (
          <>
            <p className="h5-voice-overlay__label">即将执行</p>
            <p className="h5-voice-overlay__preview">{previewText}</p>
            {asrText ? <p className="h5-voice-overlay__sub">原话：{asrText}</p> : null}
          </>
        ) : null}

        {phase === "executing" ? (
          <>
            <div className="h5-voice-overlay__spinner" />
            <p className="h5-voice-overlay__hint">正在执行…</p>
            {previewText ? <p className="h5-voice-overlay__preview h5-voice-overlay__preview--sm">{previewText}</p> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
