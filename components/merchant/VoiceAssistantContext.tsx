"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  commitBroadcast,
  fillActionMessage,
  shouldPlayActionBroadcast,
  shouldPlayIntroBroadcast,
  type AssistantBroadcastPolicy,
} from "@/lib/merchant/assistant-broadcast";
import {
  DEFAULT_ASSISTANT_SCRIPTS,
  type AssistantScriptsConfig,
} from "@/lib/merchant/assistant-defaults";
import {
  getMenuBriefWithConfig,
  getMenuGuideWithConfig,
  getUiHintWithConfig,
  pickRandom,
  type AvatarPose,
} from "@/lib/merchant/assistant-ui";
import { STORE_CHANGED_EVENT, readCurrentStoreCookie } from "@/lib/store-scope";
import { isMobileH5Viewport, MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";

const VOICE_ENABLED_KEY = "voiceila_voice_enabled";
const ASSISTANT_ENABLED_KEY = "voiceila_assistant_enabled";

type ChatMessage = { role: "user" | "assistant"; content: string };

type VoiceAssistantContextValue = {
  assistantEnabled: boolean;
  setAssistantEnabled: (v: boolean) => void;
  toggleAssistant: () => void;
  voiceEnabled: boolean;
  setVoiceEnabled: (v: boolean) => void;
  toggleVoice: () => void;
  isSpeaking: boolean;
  avatarPose: AvatarPose;
  bubbleText: string;
  chatOpen: boolean;
  setChatOpen: (v: boolean) => void;
  chatMessages: ChatMessage[];
  chatLoading: boolean;
  scripts: AssistantScriptsConfig;
  storeId: string;
  announceMenu: (menuKey: string, label: string) => void;
  markMenuHover: (menuKey: string) => void;
  announceUiHint: (hintKey: string) => void;
  announceAvatarHover: () => void;
  speakText: (text: string, pose?: AvatarPose) => Promise<void>;
  /** 介绍类播报：同 sessionKey 本次登录仅播一次 */
  speakIntro: (
    text: string,
    category: "welcome" | "menu" | "uiHint" | "hover",
    sessionKey?: string,
    pose?: AvatarPose
  ) => Promise<void>;
  /** 操作类播报：错误/完成提醒，不受会话去重限制 */
  speakAction: (text: string, category: "actionError" | "actionSuccess", pose?: AvatarPose) => Promise<void>;
  speakInboundSuccess: () => Promise<void>;
  speakCheckoutSuccess: (orderNo: string) => Promise<void>;
  speakAddProduct: (style: string, color: string, size: string) => Promise<void>;
  sendChat: (message: string, quickAction?: string) => Promise<void>;
  /** H5 按住说话时打断 TTS */
  stopSpeaking: () => void;
};

const VoiceAssistantContext = createContext<VoiceAssistantContextValue | null>(null);

export function useVoiceAssistant() {
  const ctx = useContext(VoiceAssistantContext);
  if (!ctx) throw new Error("useVoiceAssistant must be used within VoiceAssistantProvider");
  return ctx;
}

export function useVoiceAssistantOptional() {
  return useContext(VoiceAssistantContext);
}

export function VoiceAssistantProvider({ children }: { children: ReactNode }) {
  const [assistantEnabled, setAssistantEnabledState] = useState(false);
  const [voiceEnabled, setVoiceEnabledState] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);
  const [bubbleText, setBubbleText] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [scripts, setScripts] = useState<AssistantScriptsConfig>(DEFAULT_ASSISTANT_SCRIPTS);
  const [storeId, setStoreId] = useState("");
  const [welcomeDone, setWelcomeDone] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speakGenRef = useRef(0);
  const lastHoveredMenuRef = useRef<string | null>(null);
  const avatarHoverCooldownRef = useRef(0);
  const uiHintCooldownRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const configLoadedRef = useRef(false);
  const speakTextRef = useRef<(text: string, pose?: AvatarPose) => Promise<void>>(async () => {});
  const speakIntroRef = useRef<
    (text: string, category: "welcome" | "menu" | "uiHint" | "hover", sessionKey?: string, pose?: AvatarPose) => Promise<void>
  >(async () => {});
  const broadcastPolicyRef = useRef<AssistantBroadcastPolicy>(DEFAULT_ASSISTANT_SCRIPTS.broadcastPolicy);

  const avatarPose = useMemo((): AvatarPose => {
    if (isSpeaking) return chatOpen ? "happy" : "talking";
    if (bubbleText) return "talking";
    if (chatLoading) return "listening";
    if (isBlinking) return "blink";
    if (chatOpen) return "happy";
    return "smile";
  }, [isSpeaking, bubbleText, chatLoading, isBlinking, chatOpen]);

  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.removeAttribute("src");
    el.load();
  }, []);

  useEffect(() => {
    try {
      const mobile = isMobileH5Viewport();
      if (mobile) {
        setAssistantEnabledState(false);
        setVoiceEnabledState(false);
        return;
      }
      const savedAssistant = localStorage.getItem(ASSISTANT_ENABLED_KEY);
      if (savedAssistant === "0") setAssistantEnabledState(false);
      else setAssistantEnabledState(true);
      const savedVoice = localStorage.getItem(VOICE_ENABLED_KEY);
      if (savedVoice === "0") setVoiceEnabledState(false);
      else setVoiceEnabledState(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const onChange = () => {
      if (mq.matches) {
        setAssistantEnabledState(false);
        setVoiceEnabledState(false);
      } else {
        try {
          setAssistantEnabledState(localStorage.getItem(ASSISTANT_ENABLED_KEY) !== "0");
          setVoiceEnabledState(localStorage.getItem(VOICE_ENABLED_KEY) !== "0");
        } catch {
          setAssistantEnabledState(true);
          setVoiceEnabledState(true);
        }
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setStoreId(readCurrentStoreCookie() ?? "");
    const onStore = (e: Event) => {
      const id = (e as CustomEvent<{ storeId: string }>).detail?.storeId;
      if (id) setStoreId(id);
    };
    window.addEventListener(STORE_CHANGED_EVENT, onStore);
    return () => window.removeEventListener(STORE_CHANGED_EVENT, onStore);
  }, []);

  useEffect(() => {
    if (isMobileH5Viewport()) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/ai/assistant/config", { credentials: "include" });
        const j = (await res.json()) as { ok?: boolean; scripts?: AssistantScriptsConfig };
        if (!cancelled && j.ok && j.scripts) {
          setScripts(j.scripts);
          broadcastPolicyRef.current = j.scripts.broadcastPolicy;
          setChatMessages([{ role: "assistant", content: j.scripts.chatGreeting }]);
          configLoadedRef.current = true;
        }
      } catch {
        if (!cancelled) {
          setChatMessages([{ role: "assistant", content: DEFAULT_ASSISTANT_SCRIPTS.chatGreeting }]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!configLoadedRef.current && chatMessages.length === 0) {
      setChatMessages([{ role: "assistant", content: DEFAULT_ASSISTANT_SCRIPTS.chatGreeting }]);
    }
  }, [chatMessages.length]);

  useEffect(() => {
    if (!assistantEnabled || welcomeDone) return;
    const delay = scripts.welcomeDelayMs;
    const t = window.setTimeout(() => {
      setWelcomeDone(true);
      void speakIntroRef.current(scripts.welcomeMessage, "welcome", "intro:welcome", "happy");
    }, delay);
    return () => window.clearTimeout(t);
  }, [assistantEnabled, scripts.welcomeMessage, scripts.welcomeDelayMs, welcomeDone]);

  useEffect(() => {
    if (isSpeaking || chatLoading || chatOpen) return;
    let cancelled = false;
    const schedule = () => {
      const wait = 2800 + Math.random() * 3200;
      return window.setTimeout(() => {
        if (cancelled || isSpeaking) return;
        setIsBlinking(true);
        window.setTimeout(() => {
          if (!cancelled) setIsBlinking(false);
          if (!cancelled) timerId = schedule();
        }, 180);
      }, wait);
    };
    let timerId = schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      setIsBlinking(false);
    };
  }, [isSpeaking, chatLoading, chatOpen]);

  const setAssistantEnabled = useCallback(
    (v: boolean) => {
      if (isMobileH5Viewport()) return;
      setAssistantEnabledState(v);
      try {
        localStorage.setItem(ASSISTANT_ENABLED_KEY, v ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (!v) {
        speakGenRef.current += 1;
        stopAudio();
        setIsSpeaking(false);
        setBubbleText("");
        setChatOpen(false);
      }
    },
    [stopAudio]
  );

  const toggleAssistant = useCallback(() => {
    setAssistantEnabled(!assistantEnabled);
  }, [assistantEnabled, setAssistantEnabled]);

  const setVoiceEnabled = useCallback(
    (v: boolean) => {
      if (isMobileH5Viewport()) return;
      setVoiceEnabledState(v);
      try {
        localStorage.setItem(VOICE_ENABLED_KEY, v ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (!v) {
        speakGenRef.current += 1;
        stopAudio();
        setIsSpeaking(false);
        setBubbleText("");
      }
    },
    [stopAudio]
  );

  const toggleVoice = useCallback(() => {
    setVoiceEnabled(!voiceEnabled);
  }, [setVoiceEnabled, voiceEnabled]);

  const stopSpeaking = useCallback(() => {
    speakGenRef.current += 1;
    stopAudio();
    setIsSpeaking(false);
    setBubbleText("");
  }, [stopAudio]);

  const speakText = useCallback(
    (text: string, _pose?: AvatarPose) => {
      if (!assistantEnabled) return Promise.resolve();
      const trimmed = text.trim();
      if (!trimmed) return Promise.resolve();

      const gen = ++speakGenRef.current;
      stopAudio();
      setBubbleText(trimmed);

      if (!voiceEnabled) {
        window.setTimeout(() => {
          if (speakGenRef.current === gen) setBubbleText("");
        }, 4500);
        return Promise.resolve();
      }

      setIsSpeaking(true);

      const task = (async () => {
        try {
          const res = await fetch("/api/tts/synthesize", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: trimmed }),
          });
          if (speakGenRef.current !== gen) return;

          const j = (await res.json()) as {
            ok?: boolean;
            message?: string;
            audioBase64?: string;
            contentType?: string;
          };
          if (!res.ok || !j.ok || !j.audioBase64) {
            throw new Error(j.message ?? "语音合成失败");
          }
          if (speakGenRef.current !== gen) return;

          const src = `data:${j.contentType ?? "audio/mp3"};base64,${j.audioBase64}`;
          const el = audioRef.current;
          if (!el) return;

          el.src = src;
          await el.play();
          await new Promise<void>((resolve) => {
            const done = () => {
              el.removeEventListener("ended", done);
              el.removeEventListener("error", done);
              resolve();
            };
            el.addEventListener("ended", done);
            el.addEventListener("error", done);
          });
        } catch {
          if (speakGenRef.current === gen) {
            await new Promise((r) => window.setTimeout(r, 2800));
          }
        } finally {
          if (speakGenRef.current === gen) {
            setIsSpeaking(false);
            window.setTimeout(() => {
              if (speakGenRef.current === gen) setBubbleText("");
            }, 600);
          }
        }
      })();

      return task;
    },
    [assistantEnabled, stopAudio, voiceEnabled]
  );

  speakTextRef.current = speakText;

  const speakIntro = useCallback(
    (
      text: string,
      category: "welcome" | "menu" | "uiHint" | "hover",
      sessionKey?: string,
      pose?: AvatarPose
    ) => {
      if (!assistantEnabled) return Promise.resolve();
      const trimmed = text.trim();
      if (!trimmed) return Promise.resolve();
      const policy = broadcastPolicyRef.current;
      if (!shouldPlayIntroBroadcast(policy, category, sessionKey)) return Promise.resolve();
      commitBroadcast(category, sessionKey);
      return speakText(trimmed, pose);
    },
    [assistantEnabled, speakText]
  );

  speakIntroRef.current = speakIntro;

  const speakAction = useCallback(
    (text: string, category: "actionError" | "actionSuccess", pose?: AvatarPose) => {
      if (!assistantEnabled) return Promise.resolve();
      const trimmed = text.trim();
      if (!trimmed) return Promise.resolve();
      const policy = broadcastPolicyRef.current;
      if (!shouldPlayActionBroadcast(policy, category)) return Promise.resolve();
      commitBroadcast(category);
      return speakText(trimmed, pose);
    },
    [assistantEnabled, speakText]
  );

  const speakInboundSuccess = useCallback(() => {
    const msg = broadcastPolicyRef.current.actionMessages.inboundSuccess;
    return speakAction(msg, "actionSuccess", "happy");
  }, [speakAction]);

  const speakCheckoutSuccess = useCallback(
    (orderNo: string) => {
      const msg = fillActionMessage(broadcastPolicyRef.current.actionMessages.checkoutSuccess, { orderNo });
      return speakAction(msg, "actionSuccess", "happy");
    },
    [speakAction]
  );

  const speakAddProduct = useCallback(
    (style: string, color: string, size: string) => {
      const msg = fillActionMessage(broadcastPolicyRef.current.actionMessages.addProduct, { style, color, size });
      return speakAction(msg, "actionSuccess");
    },
    [speakAction]
  );

  useEffect(() => {
    broadcastPolicyRef.current = scripts.broadcastPolicy;
  }, [scripts.broadcastPolicy]);

  const markMenuHover = useCallback((menuKey: string) => {
    lastHoveredMenuRef.current = menuKey;
  }, []);

  const announceMenu = useCallback(
    (menuKey: string, label: string) => {
      if (!assistantEnabled) return;
      const hoveredFirst = lastHoveredMenuRef.current === menuKey;
      lastHoveredMenuRef.current = null;

      const text = hoveredFirst
        ? getMenuGuideWithConfig(scripts, menuKey, label)
        : getMenuBriefWithConfig(scripts, menuKey, label);
      void speakIntro(text, "menu", `intro:menu:${menuKey}`, "talking");
    },
    [assistantEnabled, scripts, speakIntro]
  );

  const announceUiHint = useCallback(
    (hintKey: string) => {
      if (!assistantEnabled) return;
      const text = getUiHintWithConfig(scripts, hintKey);
      if (!text) return;
      const now = Date.now();
      if (uiHintCooldownRef.current.key === hintKey && now - uiHintCooldownRef.current.at < 2000) return;
      uiHintCooldownRef.current = { key: hintKey, at: now };
      void speakIntro(text, "uiHint", `intro:ui:${hintKey}`, "listening");
    },
    [assistantEnabled, scripts, speakIntro]
  );

  const announceAvatarHover = useCallback(() => {
    if (!assistantEnabled) return;
    const now = Date.now();
    if (now - avatarHoverCooldownRef.current < 8000) return;
    avatarHoverCooldownRef.current = now;

    const greeting = pickRandom(scripts.hoverGreetings);
    if (greeting) void speakIntro(greeting, "hover", undefined, "happy");
  }, [assistantEnabled, scripts.hoverGreetings, speakIntro]);

  const sendChat = useCallback(
    async (message: string, quickAction?: string) => {
      if (!assistantEnabled) return;
      const trimmed = message.trim();
      if (!trimmed || chatLoading) return;
      if (!storeId) {
        setChatMessages((prev) => [
          ...prev,
          { role: "user", content: trimmed },
          { role: "assistant", content: "请先在顶部选择门店，我才能查询该店的销售与库存数据。" },
        ]);
        return;
      }
      const userMsg: ChatMessage = { role: "user", content: trimmed };
      setChatMessages((prev) => [...prev, userMsg]);
      setChatLoading(true);
      try {
        const history = chatMessages.filter((m) => m.role === "user" || m.role === "assistant");
        const res = await fetch("/api/ai/assistant/chat", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            quickAction: quickAction ?? "",
            history,
            storeId,
          }),
        });
        const j = (await res.json()) as { ok?: boolean; message?: string; reply?: string };
        const reply = j.ok && j.reply ? j.reply : j.message ?? "暂时无法回答，请稍后再试。";
        setChatMessages((prev) => [...prev, { role: "assistant", content: reply }]);
        if (chatOpen) void speakText(reply, "happy");
      } catch (e) {
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", content: e instanceof Error ? e.message : "网络错误" },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [assistantEnabled, chatLoading, chatMessages, chatOpen, speakText, storeId]
  );

  const value = useMemo(
    () => ({
      assistantEnabled,
      setAssistantEnabled,
      toggleAssistant,
      voiceEnabled,
      setVoiceEnabled,
      toggleVoice,
      isSpeaking,
      avatarPose,
      bubbleText,
      chatOpen,
      setChatOpen,
      chatMessages,
      chatLoading,
      scripts,
      storeId,
      announceMenu,
      markMenuHover,
      announceUiHint,
      announceAvatarHover,
      speakText,
      speakIntro,
      speakAction,
      speakInboundSuccess,
      speakCheckoutSuccess,
      speakAddProduct,
      sendChat,
      stopSpeaking,
    }),
    [
      assistantEnabled,
      setAssistantEnabled,
      toggleAssistant,
      voiceEnabled,
      setVoiceEnabled,
      toggleVoice,
      isSpeaking,
      avatarPose,
      bubbleText,
      chatOpen,
      chatMessages,
      chatLoading,
      scripts,
      storeId,
      announceMenu,
      markMenuHover,
      announceUiHint,
      announceAvatarHover,
      speakText,
      speakIntro,
      speakAction,
      speakInboundSuccess,
      speakCheckoutSuccess,
      speakAddProduct,
      sendChat,
      stopSpeaking,
    ]
  );

  return (
    <VoiceAssistantContext.Provider value={value}>
      {children}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio ref={audioRef} preload="none" className="hidden" />
    </VoiceAssistantContext.Provider>
  );
}
