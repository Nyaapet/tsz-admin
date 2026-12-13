import { createContext } from "react";

/** 仅弹窗编辑器把历史和保存操作放到滚动正文之外，内嵌编辑器仍由宿主排版。 */
export const VoiceDialog = createContext<{
  history: HTMLElement | null;
  actions: HTMLElement | null;
} | null>(null);

/** 短音标使用大字号，长词组沿用阅读字号，减少连读因折行而拆开。 */
export function usesCompactPronunciation(text: string) {
  return Array.from(text).length > 16;
}
