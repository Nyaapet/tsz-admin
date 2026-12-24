import { createContext, type RefObject } from "react";

// Only siblings in the same open form may switch targets.
interface FormAccentEditors {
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
