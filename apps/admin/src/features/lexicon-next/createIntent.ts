import { readSnapshot, writeSnapshot } from "@tsz/shared/recovery";
import {
  isEntryAssistantLocale,
  type EntryAssistantLocale
} from "./entryAssistant";

export interface CreateIntent {
  requestId?: string;
  entryId?: string;
  annotation?: string;
  annotationRevision: number;
  assistant?: {
    requestId: string;
    targetLocale: EntryAssistantLocale;
    baseRevision?: number;
  };
}

export function readCreateIntent(
  memory: Map<string, CreateIntent>,
  key: string,
  storage: "sessionStorage" | "localStorage" = "sessionStorage"
): CreateIntent | undefined {
  const known = memory.get(key);
  if (known) return known;
  try {
    const stored = readSnapshot<CreateIntent>(key, window[storage])?.value;
    if (
      stored &&
      Number.isSafeInteger(stored.annotationRevision) &&
      stored.annotationRevision > 0 &&
      (stored.requestId === undefined ||
        typeof stored.requestId === "string") &&
      (stored.entryId === undefined || typeof stored.entryId === "string") &&
      (stored.annotation === undefined ||
        typeof stored.annotation === "string") &&
      (stored.assistant === undefined ||
        (stored.assistant &&
          typeof stored.assistant.requestId === "string" &&
          isEntryAssistantLocale(stored.assistant.targetLocale) &&
          (stored.assistant.baseRevision === undefined ||
            (Number.isSafeInteger(stored.assistant.baseRevision) &&
              stored.assistant.baseRevision > 0))))
    ) {
      if (storage === "sessionStorage") memory.set(key, stored);
      return stored;
    }
  } catch {
    // A browser that disables storage can still retry in the open form.
  }
  return known;
}

export function storeCreateIntent(
  memory: Map<string, CreateIntent>,
  key: string,
  intent?: CreateIntent,
  storage: "sessionStorage" | "localStorage" = "sessionStorage"
) {
  if (intent) memory.set(key, intent);
  else memory.delete(key);
  try {
    if (intent) writeSnapshot(key, 1, intent, window[storage]);
    else window[storage].removeItem(key);
    if (storage === "localStorage") memory.delete(key);
    return true;
  } catch {
    return false;
  }
}
