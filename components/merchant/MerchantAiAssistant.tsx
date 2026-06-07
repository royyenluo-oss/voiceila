"use client";

import { FormEvent, useState } from "react";
import Image from "next/image";
import { AVATAR_POSE_SRC, type AvatarPose } from "@/lib/merchant/assistant-ui";
import { useVoiceAssistant } from "./VoiceAssistantContext";
import "./merchant-ai-assistant.css";

const QUICK_ACTIONS = ["今日销售", "库存状态", "会员概况", "数据统计"] as const;

function AiAvatar({ pose, speaking }: { pose: AvatarPose; speaking: boolean }) {
  return (
    <div className={`merchant-ai-avatar ${speaking ? "merchant-ai-avatar--speaking" : ""}`}>
      <span className="merchant-ai-avatar__halo" aria-hidden />
      <span className="merchant-ai-avatar__status" aria-hidden />
      <Image
        src={AVATAR_POSE_SRC[pose]}
        alt=""
        width={88}
        height={88}
        className="merchant-ai-avatar__img"
        priority
        unoptimized
      />
    </div>
  );
}

export function MerchantAiAssistant() {
  const {
    assistantEnabled,
    bubbleText,
    chatOpen,
    setChatOpen,
    chatMessages,
    chatLoading,
    sendChat,
    isSpeaking,
    avatarPose,
    voiceEnabled,
    announceAvatarHover,
  } = useVoiceAssistant();
  const [input, setInput] = useState("");

  if (!assistantEnabled) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const msg = input.trim();
    if (!msg) return;
    setInput("");
    await sendChat(msg);
  }

  return (
    <div className="merchant-ai-widget">
      {chatOpen ? (
        <div className="merchant-ai-chat" role="dialog" aria-label="Voiceila AI 助手">
          <header className="merchant-ai-chat__head">
            <span className="merchant-ai-chat__dot" aria-hidden />
            <h3>Voiceila AI 助手</h3>
            <button type="button" className="merchant-ai-chat__close" onClick={() => setChatOpen(false)} aria-label="关闭">
              ×
            </button>
          </header>
          <div className="merchant-ai-chat__body">
            {chatMessages.map((m, i) => (
              <div key={`${m.role}-${i}`} className={`merchant-ai-chat__msg merchant-ai-chat__msg--${m.role}`}>
                {m.role === "assistant" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src="/assistant/voiceila-smile.svg" alt="" className="merchant-ai-chat__mini-avatar" width={24} height={24} />
                ) : null}
                <p>{m.content}</p>
              </div>
            ))}
            {chatLoading ? <p className="merchant-ai-chat__typing">查询中…</p> : null}
            <div className="merchant-ai-chat__chips">
              {QUICK_ACTIONS.map((label) => (
                <button
                  key={label}
                  type="button"
                  disabled={chatLoading}
                  onClick={() => void sendChat(label, label)}
                  className="merchant-ai-chat__chip"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <form className="merchant-ai-chat__foot" onSubmit={(e) => void onSubmit(e)}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入问题，如：今天卖了多少？"
              disabled={chatLoading}
              className="merchant-ai-chat__input"
            />
            <button type="submit" disabled={chatLoading || !input.trim()} className="merchant-ai-chat__send" aria-label="发送">
              ➤
            </button>
          </form>
        </div>
      ) : null}

      {bubbleText && !chatOpen ? (
        <div className="merchant-ai-bubble">
          <span className="merchant-ai-bubble__icon" aria-hidden />
          <p>{bubbleText}</p>
        </div>
      ) : null}

      {!voiceEnabled && !chatOpen && !bubbleText ? (
        <div className="merchant-ai-bubble merchant-ai-bubble--muted">
          <p>语音已关闭，可在左上角开启</p>
        </div>
      ) : null}

      <button
        type="button"
        className="merchant-ai-widget__trigger"
        onClick={() => setChatOpen(!chatOpen)}
        onMouseEnter={() => announceAvatarHover()}
        aria-label="打开 AI 助手"
      >
        <AiAvatar pose={avatarPose} speaking={isSpeaking} />
      </button>
    </div>
  );
}

export function MerchantVoiceToggle() {
  const { voiceEnabled, toggleVoice, assistantEnabled } = useVoiceAssistant();
  return (
    <button
      type="button"
      className={`merchant-voice-toggle ${voiceEnabled ? "merchant-voice-toggle--on" : ""}`}
      onClick={toggleVoice}
      aria-pressed={voiceEnabled}
      disabled={!assistantEnabled}
      title={
        !assistantEnabled
          ? "请先开启助手"
          : voiceEnabled
            ? "关闭语音播报"
            : "开启语音播报"
      }
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path
          d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path d="M8 11v1a4 4 0 0 0 8 0v-1" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <path d="M12 16v3M9 21h6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
      <span>语音</span>
      <span className={`merchant-voice-toggle__pill ${voiceEnabled ? "merchant-voice-toggle__pill--on" : ""}`}>
        {voiceEnabled ? "开" : "关"}
      </span>
    </button>
  );
}

export function MerchantAssistantToggle() {
  const { assistantEnabled, toggleAssistant } = useVoiceAssistant();
  return (
    <button
      type="button"
      className={`merchant-voice-toggle ${assistantEnabled ? "merchant-voice-toggle--on" : ""}`}
      onClick={toggleAssistant}
      aria-pressed={assistantEnabled}
      title={assistantEnabled ? "关闭 AI 助手（不再播报菜单与操作提示）" : "开启 AI 助手"}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <circle cx="12" cy="9" r="4" fill="none" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
      <span>助手</span>
      <span className={`merchant-voice-toggle__pill ${assistantEnabled ? "merchant-voice-toggle__pill--on" : ""}`}>
        {assistantEnabled ? "开" : "关"}
      </span>
    </button>
  );
}
