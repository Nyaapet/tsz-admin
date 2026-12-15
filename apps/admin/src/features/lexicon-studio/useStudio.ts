import { useEffect, useState, useRef } from "react";
import { HttpError } from "@tsz/api-client";
import { studioStorage } from "./studioStorage";
import { encode, legacyCopy, type Studio } from "./model";

import {
  initialSession,
  readRevision,
  changesBetween,
  appendPage,
  attachThread,
  acknowledge,
  pageSize,
  type Session,
  type Store,
  type Revision
} from "./scale";
import type { NextStudioDocument as Snapshot } from "@tsz/types";
export type { Revision } from "./scale";
function backup(account: string, snapshot: Revision, changingFormat = true) {
  return studioStorage(
    globalThis.indexedDB,
    "backups",
    "readwrite",
    (store) => {
      if (snapshot.original !== undefined) {
        store.put(
          { revision: snapshot.revision, document: snapshot.original },
          [account, "repair"]
        );
      }
      if (changingFormat) {
        store.put(
          { revision: snapshot.revision, document: encode(snapshot.data) },
          [account, snapshot.data.format]
        );
      }
      return () => undefined;
    }
  );
}
export function readBackup(account: string, format: 1 | 2 | "repair") {
  return studioStorage(globalThis.indexedDB, "backups", "readonly", (store) => {
    const req = store.get([account, format]);
    return () => req.result as Snapshot | undefined;
  });
}
type Problem =
  "backupFailed" | "conflict" | "tooLarge" | "saveFailed" | "loadFailed";
export function useStudio(
  store: Store,
  account?: string,
  restored?: string | null
) {
  const { get, save, scale } = store;
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState<Problem>();
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string>();
  const [readError, setReadError] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const lifetime = useRef<AbortController>(null);
  const selection = useRef<AbortController>(null);
  const recent = useRef<string[]>([]);
  const index = session?.index;
  const data = session?.data;
  const saved = session?.base;
  const dirty = !!data && data !== saved?.data;
  useEffect(() => {
    if (restored === null) return;
    const controller = new AbortController();
    lifetime.current = controller;
    initialSession({ get, save, scale }, account, controller.signal, restored)
      .then((next) => {
        if (!controller.signal.aborted) setSession(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("loadFailed");
      });
    return () => {
      controller.abort();
      selection.current?.abort();
    };
  }, [get, save, scale, attempt, account, restored]);
  useEffect(() => {
    if (!session || !dirty || saving || error) return;
    const sent = session;
    const { data, base, index } = sent;
    const timer = setTimeout(() => {
      setSaving(true);
      const signal = lifetime.current?.signal;
      async function persist() {
        if (index && scale) {
          const changes = changesBetween(
            base.data,
            data,
            index.revisions,
            index.catalog
          );
          if (
            !changes.upserts.length &&
            !changes.deletes.length &&
            !changes.catalog
          ) {
            setSession((prev) =>
              prev === sent ? { ...sent, data: base.data } : prev
            );
            return;
          }
          if (account && base.data.format === 1 && base.revision > 0) {
            // The partial view is never a valid migration backup. Fetch the
            // exact whole document only once, immediately before upgrading.
            const full = await readRevision(get, signal);
            if (signal?.aborted) return;
            if (full.data.format !== 1 || full.revision !== index.catalog)
              throw new HttpError(409, "目录已变更");
            if (full.data.format === 1) {
              try {
                await backup(account, full);
              } catch {
                setError("backupFailed");
                return;
              }
            }
          }
          if (signal?.aborted) return;
          const reply = await scale.changes(changes, signal);
          if (signal?.aborted) return;
          const applied = acknowledge(sent, sent, changes, reply);
          setSession((prev) =>
            prev === sent
              ? applied
              : prev && acknowledge(prev, sent, changes, reply)
          );
        } else {
          const document = encode(data);
          if (base.original !== undefined && !account) {
            setError("backupFailed");
            return;
          }
          if (
            account &&
            base.revision > 0 &&
            (base.original !== undefined || data.format !== base.data.format)
          ) {
            try {
              await backup(account, base, data.format !== base.data.format);
            } catch {
              setError("backupFailed");
              return;
            }
          }
          if (signal?.aborted) return;
          const response = await save(
            { revision: base.revision, document },
            signal
          );
          if (!signal?.aborted)
            setSession(
              (prev) =>
                prev && { ...prev, base: { revision: response.revision, data } }
            );
        }
      }
      void persist()
        .catch((e) => {
          if (signal?.aborted) return;
          setError(
            e instanceof HttpError && e.status === 409
              ? "conflict"
              : e instanceof RangeError ||
                  (e instanceof HttpError && e.status === 413)
                ? "tooLarge"
                : "saveFailed"
          );
        })
        .finally(() => setSaving(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [session, dirty, saving, error, account, scale, save, get]);

  function change(update: (current: Studio) => Studio) {
    setSession((s) => s && { ...s, data: { ...update(s.data), format: 2 } });
    setError((p) => (p === "tooLarge" ? undefined : p));
  }
  function cancelOpen() {
    selection.current?.abort();
    setPending(undefined);
    setReadError(undefined);
  }
  async function openThread(id: string, keep: string[] = [], draft = false) {
    cancelOpen();
    recent.current = [id, ...recent.current.filter((key) => key !== id)].slice(
      0,
      6
    );
    if (!index || !scale || data?.threads.some((c) => c.id === id)) return true;
    if (saved?.data.threads.some((c) => c.id === id)) return false;
    const known = index.items.some((row) => row.id === id);
    if (draft && !known && (index.total === 0 || index.local.has(id)))
      return true;
    const controller = new AbortController();
    selection.current = controller;
    setPending(id);
    try {
      const snapshot = await scale.thread(id, controller.signal);
      if (controller.signal.aborted) return false;
      const protect = [...keep, ...recent.current];
      const record = attachThread(session!, id, snapshot, protect);
      setSession((prev) =>
        prev === session
          ? record
          : prev && attachThread(prev, id, snapshot, protect)
      );
      return true;
    } catch (e) {
      if (controller.signal.aborted) return false;
      if (draft && !known && e instanceof HttpError && e.status === 404) {
        setSession((prev) =>
          prev?.index
            ? {
                ...prev,
                index: {
                  ...prev.index,
                  local: new Set(prev.index.local).add(id)
                }
              }
            : prev
        );
        return true;
      }
      setReadError(id);
      return false;
    } finally {
      if (!controller.signal.aborted) setPending(undefined);
    }
  }
  async function more() {
    if (!index || !scale || loadingMore) return;
    setLoadingMore(true);
    setReadError(undefined);
    const signal = lifetime.current?.signal;
    try {
      // A write can reorder any previously loaded page. Detail lookups do
      // not count towards this contiguous range of summary pages.
      const start = index.refresh ? 1 : index.page + 1;
      for (let n = start; n <= index.page + 1; n++) {
        const page = await scale.threads(
          { page: n, page_size: pageSize },
          signal
        );
        if (signal?.aborted) return;
        setSession((prev) =>
          prev && prev.base.revision === saved?.revision
            ? appendPage(prev, page)
            : prev
        );
        if (n * pageSize >= page.total) break;
      }
    } catch {
      if (!signal?.aborted) setReadError("page");
    } finally {
      setLoadingMore(false);
    }
  }
  function retry() {
    if (error === "conflict" || error === "loadFailed") {
      cancelOpen();
      setSession(undefined);
      setAttempt((n) => n + 1);
    }
    setError(undefined);
  }
  function resolve(remote: Revision, next: Studio) {
    cancelOpen();
    // The compatibility endpoint is the only writer for a full conflict copy
    // or a format conversion. Never PUT a partially loaded session.
    setSession({ base: remote, data: next });
    setError(undefined);
  }
  function downgrade(full?: Revision) {
    if (!data || dirty || saving || error || !saved || (!full && index)) return;
    const source = full ?? saved;
    resolve(source, legacyCopy(source.data));
  }
  return {
    data,
    error,
    dirty,
    change,
    retry,
    saved,
    readRemote: () =>
      readRevision(
        get,
        lifetime.current?.signal,
        saved?.original !== undefined
      ),
    resolve,
    downgrade,
    index,
    more,
    loadingMore,
    openThread,
    pending,
    readError,
    cancelOpen
  };
}
