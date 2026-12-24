import { decodeLocalFields, encodeLocalFields } from "./localMeaningFields";
import type { NextDialectMeaning, NextDraft, NextSentence } from "@tsz/types";
import { validateRuntimeSchema } from "@tsz/api-client";

export const NEXT_LOCAL_DRAFT_SCHEMA_VERSION = 1;

export interface NextLocalDraftSnapshot {
  snapshot_version: 1;
  writer_id?: string;
  account_id: string;
  entry_id: string;
  target_locale: string;
  medium_locale: string;
  base_revision: number;
  draft_schema_version: 1;
  draft: NextDraft;
  edited_pairs: Record<string, NextDialectMeaning>;
  sentence_resources: NextSentence[];
  updated_at: string;
}

export interface NextLocalDraftKey {
  account_id: string;
  entry_id: string;
  target_locale: string;
  medium_locale: string;
}

const DB_NAME = "tsz-admin-drafts";
const STORE_NAME = "lexicon-next";
const DB_VERSION = 1;
const OPERATION_TIMEOUT_MS = 2000;

export function withoutRetiredContrasts<T>(draft: T): T {
  if (
    !draft ||
    typeof draft !== "object" ||
    !("meanings" in draft) ||
    !Array.isArray(draft.meanings)
  )
    return draft;
  let changed = false;
  const meanings = draft.meanings.map((meaning: unknown) => {
    if (
      !meaning ||
      typeof meaning !== "object" ||
      !("relations" in meaning) ||
      !Array.isArray(meaning.relations)
    )
      return meaning;
    const relations = meaning.relations.filter(
      (relation: unknown) =>
        !relation ||
        typeof relation !== "object" ||
        !("relation" in relation) ||
        relation.relation !== "contrast"
    );
    if (relations.length === meaning.relations.length) return meaning;
    changed = true;
    return { ...meaning, relations };
  });
  return changed ? { ...draft, meanings } : draft;
}

function toStorage(snapshot: NextLocalDraftSnapshot) {
  return encodeLocalFields({
    ...snapshot,
    draft: withoutRetiredContrasts(snapshot.draft)
  });
}

function normalizeStoredSnapshot(value: unknown) {
  value = decodeLocalFields(value);
  if (!value || typeof value !== "object" || !("draft" in value)) return value;
  const draft = withoutRetiredContrasts(value.draft);
  return draft === value.draft ? value : { ...value, draft };
}

function withTimeout<T>(promise: Promise<T>, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error(message)),
      OPERATION_TIMEOUT_MS
    );
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        globalThis.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function isValidSnapshot(
  key: NextLocalDraftKey,
  value: unknown
): value is NextLocalDraftSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<NextLocalDraftSnapshot>;
  if (
    snapshot.snapshot_version !== 1 ||
    snapshot.draft_schema_version !== NEXT_LOCAL_DRAFT_SCHEMA_VERSION ||
    snapshot.account_id !== key.account_id ||
    snapshot.entry_id !== key.entry_id ||
    snapshot.target_locale !== key.target_locale ||
    snapshot.medium_locale !== key.medium_locale ||
    typeof snapshot.base_revision !== "number" ||
    !Number.isInteger(snapshot.base_revision) ||
    snapshot.base_revision < 1 ||
    typeof snapshot.updated_at !== "string" ||
    !Array.isArray(snapshot.sentence_resources) ||
    !snapshot.sentence_resources.every(isValidSentenceResource) ||
    !snapshot.edited_pairs ||
    typeof snapshot.edited_pairs !== "object" ||
    !Object.values(snapshot.edited_pairs).every(isValidDialectMeaning)
  )
    return false;
  return validateRuntimeSchema("NextEntry", {
    id: snapshot.entry_id,
    target_language: "en",
    kind: "word",
    owner_id: snapshot.account_id,
    revision: snapshot.base_revision,
    updated_at: snapshot.updated_at,
    draft: snapshot.draft
  }).valid;
}

function isValidDialectMeaning(value: unknown): value is NextDialectMeaning {
  if (!value || typeof value !== "object") return false;
  const meaning = value as Partial<NextDialectMeaning>;
  const target = meaning.target;
  return (
    typeof meaning.meaning_id === "string" &&
    (meaning.usage === "general" ||
      meaning.usage === "en-GB" ||
      meaning.usage === "en-US") &&
    typeof meaning.no_equivalent === "boolean" &&
    typeof meaning.note === "string" &&
    typeof meaning.paired === "boolean" &&
    (target === null ||
      (!!target &&
        typeof target.entry_id === "string" &&
        typeof target.meaning_id === "string" &&
        typeof target.revision === "number" &&
        Number.isInteger(target.revision) &&
        typeof target.headword === "string" &&
        (target.part_of_speech === null ||
          typeof target.part_of_speech === "string") &&
        typeof target.gloss === "string"))
  );
}

function isValidSentenceResource(value: unknown): value is NextSentence {
  if (!value || typeof value !== "object") return false;
  const resource = value as Partial<NextSentence>;
  if (
    typeof resource.revision !== "number" ||
    !Number.isInteger(resource.revision) ||
    resource.revision < 0 ||
    typeof resource.updated_at !== "string"
  )
    return false;
  return validateRuntimeSchema("NextSentence", {
    ...resource,
    revision: Math.max(1, resource.revision),
    updated_at: resource.updated_at || "1970-01-01T00:00:00.000Z"
  }).valid;
}

function storageKey(key: NextLocalDraftKey) {
  return [
    key.account_id,
    key.entry_id,
    key.target_locale,
    key.medium_locale
  ].join(":");
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined")
    return Promise.reject(new Error("indexedDB unavailable"));
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = globalThis.setTimeout(() => {
      settled = true;
      reject(new Error("indexedDB open timed out"));
    }, OPERATION_TIMEOUT_MS);
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timeout);
      reject(request.error ?? new Error("indexedDB open failed"));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timeout);
      reject(new Error("indexedDB open blocked"));
    };
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => {
      globalThis.clearTimeout(timeout);
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
) {
  const database = await openDatabase();
  try {
    // close() blocks new transactions and lets this one finish.
    return withTimeout(
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, mode);
        const request = operation(transaction.objectStore(STORE_NAME));
        request.onerror = () =>
          reject(request.error ?? new Error("indexedDB request failed"));
        transaction.onabort = () =>
          reject(
            transaction.error ?? new Error("indexedDB transaction aborted")
          );
        transaction.oncomplete = () => resolve(request.result);
      }),
      "indexedDB operation timed out"
    );
  } finally {
    database.close();
  }
}

export async function readNextLocalDraft(key: NextLocalDraftKey) {
  const snapshot = normalizeStoredSnapshot(
    await withStore<unknown>("readonly", (store) => store.get(storageKey(key)))
  );
  if (snapshot === undefined || isValidSnapshot(key, snapshot))
    return snapshot as NextLocalDraftSnapshot | undefined;
  await clearNextLocalDraft(key);
  return undefined;
}

export async function writeNextLocalDraft(
  key: NextLocalDraftKey,
  snapshot: NextLocalDraftSnapshot
) {
  const database = await openDatabase();
  try {
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        const current = store.get(storageKey(key));
        current.onerror = () =>
          reject(current.error ?? new Error("indexedDB request failed"));
        current.onsuccess = () => {
          let existing: unknown;
          try {
            existing = normalizeStoredSnapshot(current.result);
          } catch (error) {
            transaction.abort();
            reject(error);
            return;
          }
          if (
            isValidSnapshot(key, existing) &&
            existing.updated_at > snapshot.updated_at
          ) {
            resolve();
            return;
          }
          const request = store.put(toStorage(snapshot), storageKey(key));
          request.onerror = () =>
            reject(request.error ?? new Error("indexedDB request failed"));
          request.onsuccess = () => resolve();
        };
        transaction.onabort = () =>
          reject(
            transaction.error ?? new Error("indexedDB transaction aborted")
          );
      }),
      "indexedDB operation timed out"
    );
  } finally {
    database.close();
  }
}

export async function clearNextLocalDraft(key: NextLocalDraftKey) {
  await withStore<undefined>("readwrite", (store) =>
    store.delete(storageKey(key))
  );
}

function ownsSnapshot(
  current: unknown,
  writerId: string,
  restored: NextLocalDraftSnapshot | undefined
) {
  return (
    !!current &&
    typeof current === "object" &&
    (("writer_id" in current && current.writer_id === writerId) ||
      (restored &&
        "updated_at" in current &&
        current.updated_at === restored.updated_at &&
        JSON.stringify(current) === JSON.stringify(restored)))
  );
}

// Move the active edit in one transaction. A separate draft at the destination
// must still go through the normal restore/discard prompt.
export async function switchLocalDraftTarget(
  key: NextLocalDraftKey,
  target: string,
  snapshot: NextLocalDraftSnapshot & { writer_id: string },
  restored: NextLocalDraftSnapshot | undefined,
  discardDestination?: NextLocalDraftSnapshot
) {
  const source = storageKey(key);
  const destination = storageKey({ ...key, target_locale: target });
  const previous = await withStore("readwrite", (store) => {
    const readSource = store.get(source);
    const readDestination = store.get(destination);
    readDestination.onsuccess = () => {
      const current = normalizeStoredSnapshot(readSource.result);
      const owned =
        !current || ownsSnapshot(current, snapshot.writer_id, restored);
      if (discardDestination) {
        // Only replace the exact backup the editor offered to discard.
        if (
          JSON.stringify(normalizeStoredSnapshot(readDestination.result)) !==
          JSON.stringify(discardDestination)
        ) {
          store.transaction.abort();
          return;
        }
      } else if (readDestination.result !== undefined) {
        if (!owned) store.transaction.abort();
        else store.put(toStorage(snapshot), source);
        return;
      }
      store.put(toStorage({ ...snapshot, target_locale: target }), destination);
      if (owned) store.delete(source);
    };
    return readDestination;
  });
  return !!discardDestination || previous === undefined;
}

export async function discardEditedLocalDraft(
  key: NextLocalDraftKey,
  writerId: string,
  restored: NextLocalDraftSnapshot | undefined
) {
  const id = storageKey(key);
  await withStore("readwrite", (store) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const current = normalizeStoredSnapshot(request.result);
      if (ownsSnapshot(current, writerId, restored)) {
        store.delete(id);
      }
    };
    return request;
  });
}
