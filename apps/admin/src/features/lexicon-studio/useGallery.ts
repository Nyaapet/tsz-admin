import { useEffect, useRef, useState } from "react";
import { useAuthStore } from "@/lib/auth";
import { useStudioT } from "./messages";
import {
  forget,
  recall,
  remember,
  withinLimit,
  type LocalImage
} from "./images";
import type { Thread } from "./model";

type Gallery = Record<string, LocalImage[]>;
export function useGallery(
  thread: Thread,
  warn: (s: string) => void,
  confirmedThreads: Thread[] | undefined
) {
  const account = useAuthStore((s) => s.profile?.id);
  const t = useStudioT();
  const { id } = thread;
  const [picks, setPicks] = useState<Gallery>({});
  const [local, setLocal] = useState<{ id: string; originals: LocalImage[] }>();
  const images = picks[id] ?? [];
  const hasPhotos = thread.turns.some((r) => r.images?.length);
  const [pending, setPending] = useState<Gallery>({});
  const pendingDeletion = useRef(new Map<string, string>());
  useEffect(() => {
    if (!account || !hasPhotos) return;
    let here = true;
    recall(account, id)
      .then((originals) => {
        if (here) setLocal({ id, originals });
      })
      .catch(() => {
        if (here) warn(t("localError"));
      });
    return () => {
      here = false;
    };
  }, [account, id, hasPhotos, t, warn]);
  useEffect(() => {
    if (!account || !confirmedThreads) return;
    for (const [threadId, owner] of pendingDeletion.current) {
      pendingDeletion.current.delete(threadId);
      // A conflict reload can restore the conversation along with its image references.
      if (
        owner === account &&
        !confirmedThreads.some((saved) => saved.id === threadId)
      ) {
        forget(account, threadId).catch(() => warn(t("localError")));
      }
    }
  }, [account, confirmedThreads, t, warn]);
  const originals = [
    ...images,
    ...(pending[id] ?? []),
    ...(local?.id === id ? local.originals : [])
  ];
  function select(next: LocalImage[]) {
    if (!withinLimit(next)) {
      warn(t("imageLimit"));
      return;
    }
    setPicks((prev) => ({ ...prev, [id]: next }));
  }
  function keep() {
    if (!images.length || !account) return;
    const added = images.filter(
      (i) =>
        !pending[id]?.some((p) => p.id === i.id) &&
        !local?.originals.some((p) => p.id === i.id)
    );
    if (!added.length) return;
    setPending((prev) => ({ ...prev, [id]: [...(prev[id] ?? []), ...added] }));
    remember(account, id, added).catch(() => warn(t("localError")));
  }
  function discard(threadId: string) {
    setPicks((prev) => ({ ...prev, [threadId]: [] }));
    setPending((prev) => ({ ...prev, [threadId]: [] }));
    if (local?.id === threadId) setLocal(undefined);
    if (account) pendingDeletion.current.set(threadId, account);
  }
  return { images, originals, select, keep, discard };
}
