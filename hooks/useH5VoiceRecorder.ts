"use client";

import { useCallback, useRef } from "react";

const TARGET_RATE = 16000;
export const H5_VOICE_MAX_MS = 5000;

function floatTo16BitPCM(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function downsampleBuffer(buffer: Float32Array, sampleRate: number, outRate: number): Float32Array {
  if (outRate === sampleRate) return buffer;
  const ratio = sampleRate / outRate;
  const newLen = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.min(buffer.length - 1, Math.floor(i * ratio));
    result[i] = buffer[idx];
  }
  return result;
}

function pcmLevel(analyser: AnalyserNode): number {
  const data = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / data.length);
  return Math.min(1, rms * 4.5);
}

export type H5VoiceRecorder = {
  start: (onLevel: (level: number) => void, opts?: { onPcmChunk?: (pcm: ArrayBuffer) => void }) => Promise<void>;
  stop: () => Promise<{ pcm: ArrayBuffer; sampleRate: number }>;
  cancel: () => void;
};

export function createH5VoiceRecorder(): H5VoiceRecorder {
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let levelTimer: number | null = null;
  const pcmChunks: Int16Array[] = [];
  let sampleRate = TARGET_RATE;
  let cancelled = false;

  const cleanup = () => {
    if (levelTimer) window.clearInterval(levelTimer);
    levelTimer = null;
    processor?.disconnect();
    analyser?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    processor = null;
    analyser = null;
    stream = null;
    void ctx?.close();
    ctx = null;
  };

  return {
    async start(onLevel, opts) {
      cancelled = false;
      pcmChunks.length = 0;
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("MIC_UNSUPPORTED");
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: false,
      });
      ctx = new AudioContext();
      sampleRate = ctx.sampleRate;
      const source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      processor = ctx.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (e) => {
        if (cancelled) return;
        const input = e.inputBuffer.getChannelData(0);
        const down = downsampleBuffer(input, sampleRate, TARGET_RATE);
        const pcm = floatTo16BitPCM(down);
        pcmChunks.push(pcm);
        if (opts?.onPcmChunk) {
          const chunk = pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength) as ArrayBuffer;
          opts.onPcmChunk(chunk);
        }
      };
      source.connect(processor);
      processor.connect(ctx.destination);

      levelTimer = window.setInterval(() => {
        if (analyser) onLevel(pcmLevel(analyser));
      }, 80);
    },

    async stop() {
      cancelled = true;
      if (levelTimer) window.clearInterval(levelTimer);
      levelTimer = null;
      await new Promise((r) => window.setTimeout(r, 60));
      const total = pcmChunks.reduce((n, c) => n + c.length, 0);
      const merged = new Int16Array(total);
      let offset = 0;
      for (const c of pcmChunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      cleanup();
      const buf = merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength);
      return { pcm: buf, sampleRate: TARGET_RATE };
    },

    cancel() {
      cancelled = true;
      pcmChunks.length = 0;
      cleanup();
    },
  };
}

export function pcmToBase64(pcm: ArrayBuffer): string {
  const bytes = new Uint8Array(pcm);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function micHelpMessage(code: string): string {
  if (code === "MIC_DENIED" || code === "NotAllowedError") {
    return "无法获取声音：请在浏览器设置中允许麦克风权限。微信内请点右上角「…」→ 设置 → 允许使用麦克风；或使用系统浏览器打开。";
  }
  if (code === "MIC_UNSUPPORTED") {
    return "无法获取声音：当前浏览器不支持录音，请使用 Chrome、Safari 或系统浏览器。";
  }
  if (code === "MIC_EMPTY") {
    return "未录到有效声音，请按住话筒靠近说话后再松开。";
  }
  return "接口调用失败，无法获取声音。请检查网络后重试，并确认已允许麦克风权限。";
}

export function useH5VoiceRecorderRef() {
  const ref = useRef<H5VoiceRecorder | null>(null);
  const get = useCallback(() => {
    if (!ref.current) ref.current = createH5VoiceRecorder();
    return ref.current;
  }, []);
  return get;
}
