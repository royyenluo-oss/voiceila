"use client";

import { useCallback, useMemo } from "react";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";

type FocusHandler = (e: React.FocusEvent<HTMLElement>) => void;
type ClickHandler = (e: React.MouseEvent<HTMLElement>) => void;

export function useUiHint() {
  const voice = useVoiceAssistantOptional();

  const hintFocus = useCallback(
    (hintKey: string, onFocus?: FocusHandler): FocusHandler =>
      (e) => {
        voice?.announceUiHint(hintKey);
        onFocus?.(e);
      },
    [voice]
  );

  const hintClick = useCallback(
    (hintKey: string, onClick?: ClickHandler): ClickHandler =>
      (e) => {
        voice?.announceUiHint(hintKey);
        onClick?.(e);
      },
    [voice]
  );

  return useMemo(() => ({ hintFocus, hintClick }), [hintFocus, hintClick]);
}
