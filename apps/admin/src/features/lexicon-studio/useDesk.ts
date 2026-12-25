import type { StudioSelection } from "./usage";
import { useEffect, useRef, useState } from "react";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import type { Thread, Turn } from "./model";
import { studioStorage } from "./studioStorage";

export type Trial = {
  word: string;
  selected: boolean;
  status: "waiting" | "running" | "unknown" | Turn["status"];
  requestId?: string;
  result?: Turn;
  previous?: Turn;
  marked?: boolean;
  note?: string;
  previousNote?: string;
};
export type RuleDraft = Pick<Thread, "name" | "section" | "rules" | "graded">;
export function ruleDraft({ name, section, rules, graded }: Thread): RuleDraft {
  return { name, section, rules, graded };
}
export function sameDraft(local: RuleDraft, thread: Thread) {
  return (
    local.name === thread.name &&
    local.section === thread.section &&
    local.rules === thread.rules &&
    local.graded === thread.graded
  );
}
export type Draft = {
  selection?: StudioSelection;
  lastResume?: { runId: string; index: number; count: number };
  ruleDraft?: RuleDraft;
  focusFrom?: number;
  mode?: Turn["mode"];
  chat?: string;
  template?: string;
  terms?: string;
  imageIds?: string[];
  pinned?: boolean;
  trialImages?: boolean;
  trialReferences?: boolean;
  lean?: boolean;
  focus?: string;
  trials?: Trial[];
  pending?: { requestId: string; turn: Turn };
  remainingPreview?: { text: string; rules: string; note?: string };
  // Keep a local copy until the corresponding cloud write is acknowledged.
  unsynced?: Turn[];
};
export type DraftPatch = Partial<Draft> | ((d: Draft) => Partial<Draft>);
type RecordOnDisk = { id: string; tab: string; time: number; draft: Draft };
type Drafts = Record<string, Draft>;

// Rule drafts and unsynced turns can both carry a template version.
// Remap only that metadata. Never replace text inside a saved conversation.
function adaptDraft(draft: Draft, direction: "read" | "write") {
  const [from, to] =
    direction === "read" ? ["senses", "meanings"] : ["meanings", "senses"];
  const section = <T extends { section: string }>(ref: T) =>
    ref.section === from ? { ...ref, section: to } : ref;
  const turn = (value: Turn) =>
    value.versionRef
      ? { ...value, versionRef: section(value.versionRef) }
      : value;
  return {
    ...draft,
    ...(draft.ruleDraft && { ruleDraft: section(draft.ruleDraft) }),
    ...(draft.pending && {
      pending: { ...draft.pending, turn: turn(draft.pending.turn) }
    }),
    ...(draft.unsynced && { unsynced: draft.unsynced.map(turn) }),
    ...(draft.trials && {
      trials: draft.trials.map((trial) => ({
        ...trial,
        ...(trial.result && { result: turn(trial.result) }),
        ...(trial.previous && { previous: turn(trial.previous) })
      }))
    })
  };
}

function read(account: string) {
  return studioStorage(globalThis.indexedDB, "drafts", "readonly", (store) => {
    const all = store.getAll(IDBKeyRange.bound([account], [account, []]));
    return () => all.result as RecordOnDisk[];
  });
}
function save(account: string, tab: string, id: string, draft?: Draft) {
  return studioStorage(globalThis.indexedDB, "drafts", "readwrite", (store) => {
    if (draft)
      store.put(
        {
          tab,
          id,
          time: Date.now(),
          draft: adaptDraft(draft, "write")
        },
        [account, id, tab]
      );
    else store.delete(IDBKeyRange.bound([account, id], [account, id, []]));
    return () => undefined;
  });
}
export function hasInput(d: Draft) {
  return !!(
    d.ruleDraft ||
    d.chat ||
    d.template ||
    d.terms ||
    d.imageIds?.length ||
    d.pending ||
    d.unsynced?.length ||
    d.trials?.length
  );
}
function restored(d: Draft): Draft {
  return {
    ...d,
    trials: d.trials?.map((row) =>
      row.status === "running"
        ? { ...row, status: "unknown", selected: false }
        : row
    )
  };
}

// Each tab updates its own records. A new tab may recover a closed tab's last
// draft, but must never overwrite it when the two pages are still open.
export function useDesk(account: string) {
  const key = "tsz:studio:" + account;
  const [tab] = useState(() => newWordNodeId());
  const owner = useRef(tab);
  const [active, setActive] = useState<string>();
  const [ready, setReady] = useState(false);
  const [initial, setInitial] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [writing, setWriting] = useState(0);
  const records = useRef<Drafts>(Object.create(null));
  const [drafts, setDrafts] = useState<Drafts>(() => Object.create(null));
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const previous = sessionStorage.getItem(key);
        owner.current = previous || tab;
        sessionStorage.setItem(key, owner.current);
        const rows = await read(account);
        if (!alive) return;
        const next: Drafts = Object.create(null);
        for (const r of rows.sort((a, b) => b.time - a.time)) {
          if (!next[r.id] || r.tab === owner.current)
            next[r.id] = restored(adaptDraft(r.draft, "read"));
        }
        records.current = next;
        setDrafts(next);
        const id =
          sessionStorage.getItem(key + ":active") ??
          rows.find((r) => hasInput(r.draft))?.id;
        setInitial(id);
        setActive(id);
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setReady(true);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [account, key, tab]);
  function select(id: string) {
    setActive(id);
    try {
      sessionStorage.setItem(key + ":active", id);
    } catch {
      setFailed(true);
    }
  }
  function write(id: string, patch: DraftPatch | null) {
    const old = records.current[id] ?? {};
    const draft =
      patch === null
        ? undefined
        : { ...old, ...(typeof patch === "function" ? patch(old) : patch) };
    const next: Drafts = Object.assign(Object.create(null), records.current);
    if (draft) next[id] = draft;
    else delete next[id];
    records.current = next;
    setDrafts(next);
    setWriting((n) => n + 1);
    queue.current = queue.current
      .then(() => {
        // Coalesce edits already superseded while an earlier write was in flight.
        if (!draft || records.current[id] === draft)
          return save(account, owner.current, id, draft);
      })
      .catch(() => setFailed(true))
      .finally(() => setWriting((n) => n - 1));
    return queue.current;
  }
  return {
    drafts,
    ready,
    initial,
    failed,
    writing: writing > 0,
    active,
    select,
    write
  };
}
