import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  NextLocalDraftKey,
  NextLocalDraftSnapshot
} from "./localDraftStore";
import {
  clearNextLocalDraft,
  readNextLocalDraft,
  writeNextLocalDraft
} from "./localDraftStore";

const dbName = "tsz-admin-drafts";
const storeName = "lexicon-next";
const entryId = "00000000-0000-4000-8000-000000000001";
const editorId = "00000000-0000-4000-8000-000000000002";
const otherEditorId = "00000000-0000-4000-8000-000000000003";

const key = (account_id: string): NextLocalDraftKey => ({
  account_id,
  entry_id: entryId,
  target_locale: "en-GB",
  medium_locale: "zh-Hans"
});

function snapshot(account_id: string): NextLocalDraftSnapshot {
  return {
    snapshot_version: 1,
    account_id,
    entry_id: entryId,
    target_locale: "en-GB",
    medium_locale: "zh-Hans",
    base_revision: 1,
    draft_schema_version: 1,
    draft: {
      schema_version: 1,
      headword: "centre",
      forms: [],
      meanings: []
    },
    edited_pairs: {},
    sentence_resources: [],
    updated_at: "2026-11-18T00:00:00.000Z"
  };
}

function storageKey(value: NextLocalDraftKey) {
  return [
    value.account_id,
    value.entry_id,
    value.target_locale,
    value.medium_locale
  ].join(":");
}

async function resetDatabase() {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(dbName);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

async function putRaw(keyValue: string, value: unknown) {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction(storeName, "readwrite");
      transaction.objectStore(storeName).put(value, keyValue);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

async function readRaw(keyValue: string) {
  return await new Promise<unknown>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const read = database
        .transaction(storeName, "readonly")
        .objectStore(storeName)
        .get(keyValue);
      read.onsuccess = () => {
        database.close();
        resolve(read.result);
      };
      read.onerror = () => reject(read.error);
    };
  });
}

describe("localDraftStore", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("restores legacy meaning fields without changing stored text or editing IDs", async () => {
    const k = key(editorId);
    const id = crypto.randomUUID();
    const legacy = {
      ...snapshot(editorId),
      draft: {
        schema_version: 1,
        headword: "sense",
        forms: [],
        senses: [
          { id, part_of_speech: "noun", definitions: [], equivalents: [] }
        ]
      },
      edited_pairs: {
        [id]: {
          sense_id: id,
          usage: "general",
          paired: false,
          no_equivalent: false,
          note: "sense_id",
          target: null
        }
      }
    };
    await putRaw(storageKey(k), legacy);
    const restored = await readNextLocalDraft(k);
    expect(restored).toMatchObject({
      draft: { headword: "sense", meanings: [{ id }] },
      edited_pairs: { [id]: { meaning_id: id, note: "sense_id" } }
    });
    expect(await readRaw(storageKey(k))).toEqual(legacy);
    await writeNextLocalDraft(k, restored!);
    expect(await readRaw(storageKey(k))).toEqual(legacy);
  });

  it("keeps a mixed-version backup intact on read and autosave", async () => {
    const k = key(editorId);
    const value = snapshot(editorId);
    const mixed = {
      ...value,
      draft: { ...value.draft, senses: [], meanings: [] }
    };
    await putRaw(storageKey(k), mixed);
    await expect(readNextLocalDraft(k)).rejects.toThrow();
    await expect(writeNextLocalDraft(k, value)).rejects.toThrow();
    expect(await readRaw(storageKey(k))).toEqual(mixed);
  });

  it("round-trips a dialect pair snapshot through IndexedDB", async () => {
    const value = snapshot(editorId);
    value.edited_pairs = {
      "meaning-1": {
        meaning_id: "meaning-1",
        usage: "en-GB",
        paired: true,
        no_equivalent: false,
        note: "",
        target: {
          entry_id: "peer",
          meaning_id: "peer-meaning",
          revision: 4,
          headword: "colour",
          gloss: "颜色",
          part_of_speech: "noun"
        }
      }
    };

    await writeNextLocalDraft(key(editorId), value);

    await expect(readNextLocalDraft(key(editorId))).resolves.toEqual(value);
  });

  it("clears only the selected account, entry and locale pair", async () => {
    const draftKey = key(editorId);
    const value = snapshot(editorId);
    const neighbors = [
      { ...draftKey, account_id: otherEditorId },
      { ...draftKey, entry_id: crypto.randomUUID() },
      { ...draftKey, target_locale: "en-US" },
      { ...draftKey, medium_locale: "zh-Hant" }
    ];
    await writeNextLocalDraft(draftKey, value);
    for (const neighbor of neighbors)
      await writeNextLocalDraft(neighbor, { ...value, ...neighbor });

    await clearNextLocalDraft(draftKey);

    await expect(readNextLocalDraft(draftKey)).resolves.toBeUndefined();
    for (const neighbor of neighbors)
      await expect(readNextLocalDraft(neighbor)).resolves.toEqual({
        ...value,
        ...neighbor
      });
  });

  it("removes an invalid snapshot after reading it", async () => {
    const draftKey = key("editor");
    await putRaw(storageKey(draftKey), {
      ...snapshot(draftKey.account_id),
      draft_schema_version: 99
    });

    await expect(readNextLocalDraft(draftKey)).resolves.toBeUndefined();
    await expect(readRaw(storageKey(draftKey))).resolves.toBeUndefined();
  });

  it("recovers older contrasts without discarding other draft changes", async () => {
    const draftKey = key(editorId);
    const value = snapshot(editorId);
    const synonym = {
      id: crypto.randomUUID(),
      relation: "synonym",
      score: "100",
      target_word_id: otherEditorId,
      target_meaning_id: crypto.randomUUID()
    };
    const meaning = {
      id: crypto.randomUUID(),
      part_of_speech: "noun",
      definitions: [],
      equivalents: [],
      relations: [synonym]
    };
    const contrast = {
      ...synonym,
      id: crypto.randomUUID(),
      relation: "contrast",
      target_publication_id: crypto.randomUUID()
    };
    const recovered = {
      ...value,
      draft: { ...value.draft, headword: "center", meanings: [meaning] }
    };
    await putRaw(storageKey(draftKey), {
      ...recovered,
      draft: {
        ...recovered.draft,
        meanings: [{ ...meaning, relations: [contrast, synonym] }]
      }
    });
    await expect(readNextLocalDraft(draftKey)).resolves.toEqual(recovered);
  });

  it("reports unavailable IndexedDB instead of silently returning a draft", async () => {
    const original = globalThis.indexedDB;
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: undefined
    });
    try {
      await expect(readNextLocalDraft(key(editorId))).rejects.toThrow(
        "indexedDB unavailable"
      );
      await expect(
        writeNextLocalDraft(key(editorId), snapshot(editorId))
      ).rejects.toThrow("indexedDB unavailable");
    } finally {
      Object.defineProperty(globalThis, "indexedDB", {
        configurable: true,
        value: original
      });
    }
  });

  it("does not let a stale tab overwrite a newer snapshot", async () => {
    const newer = snapshot(editorId);
    newer.updated_at = "2026-11-18T00:00:02.000Z";
    const stale = snapshot(editorId);
    stale.updated_at = "2026-11-18T00:00:01.000Z";

    await writeNextLocalDraft(key(editorId), newer);
    await writeNextLocalDraft(key(editorId), stale);

    await expect(readNextLocalDraft(key(editorId))).resolves.toEqual(newer);
  });

  it("fails fast when opening IndexedDB is blocked", async () => {
    const open = vi.spyOn(indexedDB, "open").mockImplementation(() => {
      const request = {} as IDBOpenDBRequest;
      queueMicrotask(() =>
        request.onblocked?.(new Event("blocked") as IDBVersionChangeEvent)
      );
      return request;
    });
    try {
      await expect(readNextLocalDraft(key(editorId))).rejects.toThrow(
        "indexedDB open blocked"
      );
    } finally {
      open.mockRestore();
    }
  });
});
