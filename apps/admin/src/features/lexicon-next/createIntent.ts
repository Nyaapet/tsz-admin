import { readSnapshot, writeSnapshot } from "@tsz/shared/recovery";

export interface CreateIntent {
  requestId?: string;
  entryId?: string;
  annotation?: string;
  annotationRevision: number;
}

export function readCreateIntent(
  memory: Map<string, CreateIntent>,
  key: string
): CreateIntent | undefined {
  const known = memory.get(key);
  if (known) return known;
  try {
    const stored = readSnapshot<CreateIntent>(key, sessionStorage)?.value;
    if (
      stored &&
      Number.isSafeInteger(stored.annotationRevision) &&
      stored.annotationRevision > 0 &&
      (stored.requestId === undefined ||
        typeof stored.requestId === "string") &&
      (stored.entryId === undefined || typeof stored.entryId === "string") &&
      (stored.annotation === undefined || typeof stored.annotation === "string")
    ) {
      memory.set(key, stored);
      return stored;
    }
  } catch {
    // A browser that disables session storage can still retry in the open form.
  }
}

export function storeCreateIntent(
  memory: Map<string, CreateIntent>,
  key: string,
  intent?: CreateIntent
) {
  if (intent) memory.set(key, intent);
  else memory.delete(key);
  try {
    if (intent) writeSnapshot(key, 1, intent, sessionStorage);
    else sessionStorage.removeItem(key);
  } catch {
    // Keep the in-memory intent available until the form closes.
  }
}
