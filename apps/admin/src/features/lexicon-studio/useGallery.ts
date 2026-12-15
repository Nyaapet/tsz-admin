import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/lib/auth";
import { useStudioT } from "./messages";
import {
  forget,
  removeUnsentImages,
  recall,
  remember,
  withinLimit,
  type LocalImage
} from "./images";
import type { Draft } from "./useDesk";
import type { Thread } from "./model";

export function useGallery(
  thread: Thread,
  warn: (s: string) => void,
  draft: Draft,
  setSelected: (ids: string[]) => void
) {
  const account = useAuthStore((s) => s.profile?.id);
  const t = useStudioT();
  const { id } = thread;
  const selected = draft.imageIds ?? [];
  const [local, setLocal] = useState<{ id: string; originals: LocalImage[] }>();
  const [added, setAdded] = useState(() => new Map<string, LocalImage[]>());
  const [failed, setFailed] = useState(false);
  const [writing, setWriting] = useState(0);
  const pending = useRef(Promise.resolve());
  const needsLoad =
    !!selected.length || thread.turns.some((r) => r.images?.length);
  useEffect(() => {
    if (!account || !needsLoad) return;
    let alive = true;
    recall(account, id)
      .then((originals) => {
        if (alive) setLocal({ id, originals });
      })
      .catch(() => {
        if (alive) {
          setFailed(true);
          setLocal({ id, originals: [] });
        }
      });
    return () => {
      alive = false;
    };
  }, [account, id, needsLoad]);
  const originals = [
    ...(added.get(id) ?? []),
    ...(local?.id === id ? local.originals : [])
  ];
  const images = selected.flatMap(
    (key) => originals.find((img) => img.id === key) ?? []
  );
  const missing = images.length !== selected.length;
  function select(next: LocalImage[]) {
    if (!withinLimit(next)) {
      warn(t("imageLimit"));
      return;
    }
    const fresh = next.filter(
      (img) => !originals.some((old) => img.id === old.id)
    );
    if (account && fresh.length) {
      setAdded((prev) =>
        new Map(prev).set(id, [...(prev.get(id) ?? []), ...fresh])
      );
      setWriting((n) => n + 1);
      pending.current = pending.current
        .then(() => remember(account, id, fresh))
        .catch(() => setFailed(true))
        .finally(() => setWriting((n) => n - 1));
    }
    const ids = next.map((img) => img.id);
    // Never remove historical originals when toggling their inclusion in a request.
    const removed = selected.filter(
      (key) =>
        !ids.includes(key) &&
        !thread.turns.some((r) => r.images?.some((img) => img.id === key)) &&
        !draft.pending?.turn.images?.some((img) => img.id === key) &&
        !draft.unsynced?.some((r) => r.images?.some((img) => img.id === key)) &&
        !draft.trials?.some(
          (r) =>
            r.result?.images?.some((img) => img.id === key) ||
            r.previous?.images?.some((img) => img.id === key)
        )
    );
    if (account && removed.length) {
      setAdded((prev) =>
        new Map(prev).set(
          id,
          (prev.get(id) ?? []).filter((img) => !removed.includes(img.id))
        )
      );
      setWriting((n) => n + 1);
      pending.current = pending.current
        .then(() => removeUnsentImages(account, id, removed))
        .catch(() => setFailed(true))
        .finally(() => setWriting((n) => n - 1));
    }
    setSelected(ids);
  }
  function discard(threadId: string) {
    setAdded((prev) => {
      const next = new Map(prev);
      next.delete(threadId);
      return next;
    });
    if (local?.id === threadId) setLocal(undefined);
    if (account)
      pending.current = pending.current
        .then(() => forget(account, threadId))
        .catch(() => setFailed(true));
  }
  return {
    images,
    originals,
    select,
    discard,
    missing,
    loading: missing && local?.id !== id,
    failed,
    writing: writing > 0
  };
}
