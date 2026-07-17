"use client";

import { XfyunIatTextAccumulator, extractXfyunSegmentText } from "@/lib/ai/xfyun-iat";
import { pcmToBase64 } from "@/hooks/useH5VoiceRecorder";

const CHUNK_BYTES = 1280;

type XfyunWsPayload = {
  code?: number;
  message?: string;
  data?: {
    status?: number;
    result?: Parameters<XfyunIatTextAccumulator["push"]>[0];
  };
};

export type XfyunIatSession = {
  connect: () => Promise<void>;
  feedPcm: (pcm: ArrayBuffer) => void;
  finish: () => Promise<string>;
  cancel: () => void;
};

export function createXfyunIatSession(opts: {
  wsUrl: string;
  appId: string;
  business: Record<string, unknown>;
  onText?: (text: string) => void;
}): XfyunIatSession {
  let ws: WebSocket | null = null;
  const acc = new XfyunIatTextAccumulator();
  let pending = new Uint8Array(0);
  let sentFirst = false;
  let finished = false;

  const fail = (msg: string) => {
    throw new Error(msg);
  };

  function flush(status: 0 | 1 | 2) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (!pending.length && status !== 2) return;

    let offset = 0;
    const bytes = pending;
    if (!bytes.length && status === 2) {
      ws.send(
        JSON.stringify({
          common: !sentFirst ? { app_id: opts.appId } : undefined,
          business: !sentFirst ? opts.business : undefined,
          data: {
            status: 2,
            format: "audio/L16;rate=16000",
            encoding: "raw",
            audio: "",
          },
        })
      );
      sentFirst = true;
      return;
    }

    while (offset < bytes.length) {
      const end = Math.min(offset + CHUNK_BYTES, bytes.length);
      const slice = bytes.subarray(offset, end);
      const isLast = status === 2 && end >= bytes.length;
      const frameStatus: 0 | 1 | 2 = !sentFirst ? 0 : isLast ? 2 : 1;
      ws.send(
        JSON.stringify({
          common: !sentFirst ? { app_id: opts.appId } : undefined,
          business: !sentFirst ? opts.business : undefined,
          data: {
            status: frameStatus,
            format: "audio/L16;rate=16000",
            encoding: "raw",
            audio: pcmToBase64(slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength)),
          },
        })
      );
      sentFirst = true;
      offset = end;
      if (isLast) break;
    }
    pending = new Uint8Array(0);
  }

  return {
    async connect() {
      ws = new WebSocket(opts.wsUrl);
      await new Promise<void>((resolve, reject) => {
        if (!ws) return reject(new Error("WebSocket 创建失败"));
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error("讯飞听写连接失败"));
        ws.onmessage = (ev) => {
          try {
            const payload = JSON.parse(String(ev.data)) as XfyunWsPayload;
            if (payload.code !== 0) return;
            if (payload.data?.result) {
              acc.push(payload.data.result);
              opts.onText?.(acc.text());
            }
          } catch {
            /* ignore partial */
          }
        };
      });
    },

    feedPcm(pcm: ArrayBuffer) {
      if (finished) return;
      const incoming = new Uint8Array(pcm);
      const merged = new Uint8Array(pending.length + incoming.length);
      merged.set(pending, 0);
      merged.set(incoming, pending.length);
      pending = merged;
      while (pending.length >= CHUNK_BYTES) {
        const chunk = pending.subarray(0, CHUNK_BYTES);
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            common: !sentFirst ? { app_id: opts.appId } : undefined,
            business: !sentFirst ? opts.business : undefined,
            data: {
              status: !sentFirst ? 0 : 1,
              format: "audio/L16;rate=16000",
              encoding: "raw",
              audio: pcmToBase64(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength)),
            },
          })
        );
        sentFirst = true;
        pending = pending.subarray(CHUNK_BYTES);
      }
    },

    finish() {
      finished = true;
      return new Promise<string>((resolve, reject) => {
        if (!ws) {
          reject(new Error("讯飞听写未连接"));
          return;
        }
        const timer = window.setTimeout(() => {
          reject(new Error("讯飞听写超时"));
        }, 12_000);
        const prev = ws.onmessage;
        ws.onmessage = (ev) => {
          prev?.call(ws as WebSocket, ev);
          try {
            const payload = JSON.parse(String(ev.data)) as XfyunWsPayload;
            if (payload.code !== 0) {
              window.clearTimeout(timer);
              reject(new Error(payload.message ?? "讯飞听写失败"));
              return;
            }
            if (payload.data?.status === 2) {
              window.clearTimeout(timer);
              const text = acc.text().trim();
              if (!text) reject(new Error("未识别到有效语音"));
              else resolve(text);
            }
          } catch {
            /* wait */
          }
        };
        try {
          flush(2);
        } catch (e) {
          window.clearTimeout(timer);
          reject(e instanceof Error ? e : new Error("发送音频失败"));
        }
      });
    },

    cancel() {
      finished = true;
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      ws = null;
      acc.reset();
      pending = new Uint8Array(0);
    },
  };
}

// re-export for tests
export { extractXfyunSegmentText };
