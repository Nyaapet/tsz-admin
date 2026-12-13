import { createContext } from "react";

/** 仅弹窗编辑器把历史和保存操作放到滚动正文之外，内嵌编辑器仍由宿主排版。 */
export const VoiceDialog = createContext<{
  history: HTMLElement | null;
  actions: HTMLElement | null;
} | null>(null);
