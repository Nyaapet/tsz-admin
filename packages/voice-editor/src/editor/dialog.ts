import { createContext, useLayoutEffect, type ReactNode } from "react";

export type PronunciationKeyboardMode =
  "common" | "all" | "single" | "double" | "consonant" | "mark";
export interface PronunciationDialog {
  originalText: string;
  keyboard: PronunciationKeyboardMode;
  onKeyboardChange: (mode: PronunciationKeyboardMode) => void;
  feedback?: ReactNode;
}

/** 仅弹窗编辑器把历史和保存操作放到滚动正文之外，内嵌编辑器仍由宿主排版。 */
export const VoiceDialog = createContext<{
  history: HTMLElement | null;
  formSettings?: boolean;
  pronunciation?: PronunciationDialog;
  actions: HTMLElement | null;
} | null>(null);

/** 短音标使用大字号，长词组沿用阅读字号，减少连读因折行而拆开。 */
export function usesCompactPronunciation(text: string) {
  return Array.from(text).length > 16;
}

/** 词形内的弹窗关闭时直接卸载，底层 Dialog 来不及在退出动画后归还焦点。 */
export function useFormDialogFocus(enabled: boolean) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const trigger = document.activeElement;
    if (!(trigger instanceof HTMLElement) || trigger === document.body) return;
    return () => {
      requestAnimationFrame(() => {
        if (trigger.isConnected && document.activeElement === document.body)
          trigger.focus({ preventScroll: true });
      });
    };
  }, [enabled]);
}
