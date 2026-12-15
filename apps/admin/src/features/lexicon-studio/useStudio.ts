import { useEffect, useState } from "react";
import { HttpError } from "@tsz/api-client";
import { decode, encode, type Studio } from "./model";

type Snapshot = { revision: number; document: string };
type Store = {
  get: (signal?: AbortSignal) => Promise<Snapshot>;
  save: (input: Snapshot, signal?: AbortSignal) => Promise<Snapshot>;
};
type Problem = "conflict" | "tooLarge" | "saveFailed" | "loadFailed";
export function useStudio({ get, save }: Store) {
  const [data, setData] = useState<Studio>();
  const [saved, setSaved] = useState<{ revision: number; data: Studio }>();
  const [error, setError] = useState<Problem>();
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    get(controller.signal)
      .then(({ revision, document }) => {
        if (controller.signal.aborted) return;
        const initial = decode(document);
        setSaved({ revision, data: initial });
        setData(initial);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("loadFailed");
      });
    return () => controller.abort();
  }, [get, attempt]);

  const dirty = !!data && data !== saved?.data;
  useEffect(() => {
    if (!data || !saved || !dirty || saving || error) return;
    const timer = setTimeout(() => {
      let document: string;
      try {
        document = encode(data);
      } catch {
        setError("tooLarge");
        return;
      }
      setSaving(true);
      save({ revision: saved.revision, document })
        .then((response) => {
          setSaved({ revision: response.revision, data });
        })
        .catch((e) => {
          setError(
            e instanceof HttpError && e.status === 409
              ? "conflict"
              : "saveFailed"
          );
        })
        .finally(() => setSaving(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [save, data, dirty, saved, saving, error]);
  function change(update: (current: Studio) => Studio) {
    setData((current) => (current ? update(current) : current));
    setError((p) => (p === "tooLarge" ? undefined : p));
  }
  function retry() {
    if (error === "conflict" || error === "loadFailed") {
      setData(undefined);
      setSaved(undefined);
      setAttempt((n) => n + 1);
    }
    setError(undefined);
  }
  return { data, error, dirty, change, retry };
}
