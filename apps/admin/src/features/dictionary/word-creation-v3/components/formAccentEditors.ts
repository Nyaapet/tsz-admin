import { createContext, type RefObject } from "react";

import type { PronunciationKeyboardMode } from "@tsz/voice-editor/dialog";

// Only siblings in the same open form may switch targets.
interface FormAccentEditors {
  /** 只在同一次口音切换时传递键盘布局，不传递正文或历史。 */
  keyboard: RefObject<PronunciationKeyboardMode | null>;
  uk: RefObject<HTMLButtonElement | null>;
  us: RefObject<HTMLButtonElement | null>;
}

export interface VoiceTarget {
  pronunciationId: string;
  dialect: "uk" | "us";
}
export type OpenFormContent = (formId: string, target?: VoiceTarget) => void;
export const FormStudioContext = createContext<{
  target?: VoiceTarget;
  editors?: FormAccentEditors;
} | null>(null);
