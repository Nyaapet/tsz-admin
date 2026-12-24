import { HttpError } from "@tsz/api-client";
import type {
  NextStudioDocument,
  NextStudioChanges,
  NextStudioChangeResult,
  NextStudioThreadPage,
  NextStudioThreadSummary,
  NextStudioThreadQuery
} from "@tsz/types";
import {
  decode,
  decodeThread,
  encodeThread,
  stringifyStudioDocument,
  type Studio,
  type Thread
} from "./model";

export type Scale = {
  catalog: (signal?: AbortSignal) => Promise<NextStudioDocument>;
  threads: (
    input: NextStudioThreadQuery,
    signal?: AbortSignal
  ) => Promise<NextStudioThreadPage>;
  thread: (id: string, signal?: AbortSignal) => Promise<NextStudioDocument>;
  changes: (
    input: NextStudioChanges,
    signal?: AbortSignal
  ) => Promise<NextStudioChangeResult>;
};
export type Store = {
  get: (signal?: AbortSignal) => Promise<NextStudioDocument>;
  save: (
    input: NextStudioDocument,
    signal?: AbortSignal
  ) => Promise<NextStudioDocument>;
  scale?: Scale;
};
export type Revision = { revision: number; data: Studio; original?: string };
export type ThreadIndex = {
  page: number;
  refresh: boolean;
  local: Set<string>;
  deleted: Set<string>;
  total: number;
  items: NextStudioThreadSummary[];
  revisions: Map<string, number>;
  catalog: number;
};
export type Session = { base: Revision; data: Studio; index?: ThreadIndex };
export const pageSize = 30;
const unsupported = (e: unknown) =>
  e instanceof HttpError && (e.status === 404 || e.status === 405);

export async function readRevision(
  get: Store["get"],
  signal?: AbortSignal,
  repair = false
): Promise<Revision> {
  const { revision, document } = await get(signal);
  const data = decode(document);
  if (!repair) return { revision, data };

  // Old clients could slice through a surrogate pair in a display label.
  // Only sources contains string array items in the strict document schema.
  let changed = false;
  const corrected = JSON.stringify(data, function (key, value: unknown) {
    if (typeof value !== "string" || !/[\uD800-\uDFFF]/u.test(value))
      return value;
    if (key !== "title" && key !== "name" && !Array.isArray(this))
      throw new Error("invalid document character");
    changed = true;
    return value.replace(/[\uD800-\uDFFF]/gu, "\uFFFD");
  });
  return changed
    ? { revision, data: decode(corrected), original: document }
    : { revision, data };
}
function parseCatalog(doc: NextStudioDocument): Studio {
  if (doc.revision === 0 && !doc.document)
    return { format: 2, threads: [], templates: [], library: [] };
  const value = JSON.parse(doc.document);
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    "threads" in value
  )
    throw new Error("catalog");
  return decode(JSON.stringify({ ...value, threads: [] }));
}
async function catalog(
  store: Pick<Store, "get" | "scale">,
  signal?: AbortSignal
): Promise<Revision | undefined> {
  const { scale } = store;
  if (!scale) return;
  try {
    const result = await scale.catalog(signal);
    return { revision: result.revision, data: parseCatalog(result) };
  } catch (e) {
    if (e instanceof HttpError && e.status === 422) {
      const full = await readRevision(store.get, signal, true);
      if (full.original !== undefined && full.revision > 0) return full;
    }
    if (!unsupported(e)) throw e;
  }
}
export async function loadCatalog(
  store: Pick<Store, "get" | "scale">,
  signal?: AbortSignal
) {
  const snap = await catalog(store, signal);
  if (!snap) return store.get(signal);
  return {
    revision: snap.revision,
    document: JSON.stringify({ ...snap.data, threads: [] })
  };
}
function summary(row: Thread, revision: number): NextStudioThreadSummary {
  return {
    id: row.id,
    title: row.title,
    revision,
    turn_count: row.turns.length,
    pinned: !!row.pinned,
    archived: !!row.archived
  };
}
function toThread(id: string, snapshot: NextStudioDocument) {
  const detail = decodeThread(snapshot.document);
  if (detail.id !== id || snapshot.revision < 1)
    throw new Error("thread mismatch");
  return detail;
}
export async function initialSession(
  store: Store,
  account: string | undefined,
  signal: AbortSignal,
  restored?: string
): Promise<Session> {
  const assets = await catalog(store, signal);
  if (!store.scale || !assets || assets.original !== undefined) {
    const base = assets ?? (await readRevision(store.get, signal));
    return { base, data: base.data };
  }
  const first = await store.scale.threads(
    { page: 1, page_size: pageSize },
    signal
  );
  const index: ThreadIndex = {
    items: first.items,
    refresh: false,
    local: new Set(),
    deleted: new Set(),
    total: first.total,
    page: 1,
    catalog: assets.revision,
    revisions: new Map()
  };
  let active = restored;
  try {
    if (account)
      active =
        sessionStorage.getItem("tsz:studio:" + account + ":active") ?? restored;
  } catch {
    /* storage may be disabled */
  }
  const pick = first.items.find((r) => !r.archived)?.id;
  const data = assets.data;
  for (const key of new Set([active, pick])) {
    if (!key || (!first.total && !first.items.length)) continue;
    try {
      const snapshot = await store.scale.thread(key, signal);
      const thread = toThread(key, snapshot);
      data.threads = [thread];
      index.revisions.set(key, snapshot.revision);
      if (!index.items.some((r) => r.id === key))
        index.items = [summary(thread, snapshot.revision), ...index.items];
      break;
    } catch (e) {
      if (
        !(e instanceof HttpError && e.status === 404 && key === active) ||
        first.items.some((row) => row.id === key)
      )
        throw e;
      index.local.add(key);
    }
  }
  return { base: { data, revision: first.revision }, data, index };
}
export function changesBetween(
  base: Studio,
  data: Studio,
  revisions: Map<string, number>,
  catalogRevision: number
): NextStudioChanges {
  const before = new Map(base.threads.map((c) => [c.id, c]));
  const upserts: NextStudioDocument[] = [];
  for (const c of data.threads) {
    const old = before.get(c.id);
    if (old !== c)
      upserts.push({
        revision: revisions.get(c.id) ?? 0,
        document: encodeThread(c)
      });
    before.delete(c.id);
  }
  const deletes = Array.from(before.keys(), (id) => {
    const revision = revisions.get(id);
    if (!revision) throw new Error("missing thread revision");
    return { id, revision };
  });
  const changes: NextStudioChanges = { upserts, deletes };
  if (
    data.templates !== base.templates ||
    data.library !== base.library ||
    (base.format === 1 && (upserts.length > 0 || deletes.length > 0))
  ) {
    changes.catalog = {
      revision: catalogRevision,
      document: stringifyStudioDocument({
        format: 2,
        templates: data.templates,
        library: data.library
      })
    };
  }
  return changes;
}
export function appendPage(
  session: Session,
  page: NextStudioThreadPage
): Session {
  const { index } = session;
  if (!index || page.page > index.page + 1) return session;
  const seen = new Set(index.items.map((c) => c.id));
  const items = [...index.items, ...page.items.filter((c) => !seen.has(c.id))];
  return {
    ...session,
    index: {
      ...index,
      page: index.refresh ? page.page : Math.max(index.page, page.page),
      refresh: false,
      total: page.total,
      items
    }
  };
}
export function attachThread(
  s: Session,
  id: string,
  snapshot: NextStudioDocument,
  keep: string[]
): Session {
  if (
    !s.index ||
    s.data.threads.some((c) => c.id === id) ||
    s.base.data.threads.some((c) => c.id === id)
  )
    return s;
  const row = toThread(id, snapshot);
  const revisions = new Map(s.index.revisions);
  const items = s.index.items.some((r) => r.id === id)
    ? s.index.items
    : [summary(row, snapshot.revision), ...s.index.items];
  revisions.set(id, snapshot.revision);
  // Keep dirty/streaming conversations even when the clean detail cache is full.
  const retained = new Set([id, ...keep]);
  const savedById = new Map(s.base.data.threads.map((c) => [c.id, c]));
  for (const c of s.data.threads)
    if (c !== savedById.get(c.id)) retained.add(c.id);
  for (const c of [...s.data.threads].reverse())
    if (retained.size < 8) retained.add(c.id);
  const attach = (d: Studio) => ({
    ...d,
    threads: [
      ...d.threads.filter(
        (c) => retained.has(c.id) || !s.data.threads.some((r) => r.id === c.id)
      ),
      row
    ]
  });
  const data = attach(s.data);
  const base = s.data === s.base.data ? data : attach(s.base.data);
  for (const key of revisions.keys())
    if (!base.threads.some((c) => c.id === key)) revisions.delete(key);
  return {
    data,
    base: { ...s.base, data: base },
    index: { ...s.index, items, revisions }
  };
}
export function acknowledge(
  s: Session,
  sent: Session,
  changes: NextStudioChanges,
  result: NextStudioChangeResult
): Session {
  if (!s.index || !sent.index) return s;
  const revisions = new Map(s.index.revisions);
  const removed = new Set(changes.deletes.map((r) => r.id));
  const updated = new Map(result.threads.map((r) => [r.id, r.revision]));
  const changed = sent.data.threads.filter((c) => updated.has(c.id));
  if (
    changed.length !== changes.upserts.length ||
    updated.size !== changed.length
  )
    throw new Error("save mismatch");
  const deleted = new Set(s.index.deleted);
  const local = new Set(s.index.local);
  let total = s.index.total;
  for (const key of removed) {
    revisions.delete(key);
    deleted.add(key);
    total--;
  }
  for (const [id, revision] of updated) {
    if (!revisions.has(id)) total++;
    local.delete(id);
    deleted.delete(id);
    revisions.set(id, revision);
  }
  // A detail may have arrived while this save was in flight. Preserve its
  // baseline, but never mark edits made after the request as saved.
  const baseline: Studio = {
    ...(changes.catalog ? sent.data : s.base.data),
    format: 2,
    threads: [
      ...changed,
      ...s.base.data.threads.filter(
        (c) => !removed.has(c.id) && !updated.has(c.id)
      )
    ]
  };
  const clean =
    s.data.templates === baseline.templates &&
    s.data.library === baseline.library &&
    s.data.threads.length === baseline.threads.length &&
    s.data.threads.every((c) => baseline.threads.includes(c));
  const index = {
    ...s.index,
    revisions,
    local,
    deleted,
    // Opening a result outside the loaded pages does not advance the contiguous range.
    refresh:
      s.index.refresh ||
      ((removed.size > 0 || updated.size > 0) &&
        s.index.page * pageSize < s.index.total),
    total: Math.max(0, total),
    catalog: changes.catalog ? result.catalog_revision : s.index.catalog,
    items: [
      ...changed.map((c) => summary(c, updated.get(c.id)!)),
      ...s.index.items.filter((r) => !updated.has(r.id) && !removed.has(r.id))
    ]
  };
  return {
    index,
    data: s.data,
    base: { revision: result.revision, data: clean ? s.data : baseline }
  };
}
