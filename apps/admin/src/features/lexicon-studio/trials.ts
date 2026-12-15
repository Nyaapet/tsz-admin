import type { Draft, DraftPatch, Trial } from "./useDesk";
import { scopeOf, type Thread, type Turn } from "./model";
import type { Checkpoints } from "./useConversation";

export function trialList(terms: string[], rows: Trial[] = []) {
  return terms.map(
    (word): Trial =>
      rows.find((r) => r.word === word) ?? {
        word,
        status: "waiting",
        selected: false
      }
  );
}

export function trialContext(
  thread: Thread,
  draft: Draft,
  mode: Turn["mode"]
): Thread {
  const references =
    mode === "preview" && !draft.trialReferences ? [] : thread.references;
  if (mode === "preview") return { ...thread, references };
  if (draft.focus && mode === "chat") {
    const result = draft.trials?.find((r) => r.word === draft.focus)?.result;
    if (result?.status === "done")
      return {
        ...thread,
        turns: [
          ...thread.turns.filter((r) => scopeOf(r) === "fixed"),
          { ...result, remember: undefined, scope: "history" },
          ...thread.turns
            .slice(draft.focusFrom ?? thread.turns.length)
            .filter((r) => r.mode === "chat" && scopeOf(r) !== "fixed")
        ]
      };
  }
  if (draft.lean)
    return {
      ...thread,
      references: [],
      turns: thread.turns.filter((t) => scopeOf(t) === "fixed")
    };
  return thread;
}

// Checkpoint the exact word before dispatch. After reload "running" becomes
// unknown, never waiting. Only an explicit action may issue another request.
export function checkpoints(
  write: (patch: DraftPatch) => Promise<void>,
  options: {
    rows?: Trial[];
    targets?: string[];
    clear?: "chat" | "template";
    usedImages: boolean;
    autoBatch?: { targets: string[]; rules: string; note?: string };
  }
): Checkpoints {
  const { rows, targets, clear, usedImages } = options;
  function update(
    d: Draft,
    index: number,
    transform: (row: Trial) => Trial,
    initial = false
  ) {
    const all = initial && index === 0 ? rows : d.trials;
    return all?.map((r) => (r.word === targets?.[index] ? transform(r) : r));
  }
  return {
    start: (index, requestId, turn) =>
      write((d) => ({
        ...(targets
          ? {
              trials: update(
                d,
                index,
                (r) => ({
                  ...r,
                  requestId,
                  status: "running",
                  selected: false,
                  previous: r.status === "done" ? r.result : r.previous,
                  previousNote: r.status === "done" ? r.note : r.previousNote,
                  result: turn
                }),
                true
              )
            }
          : { pending: { requestId, turn } })
      })),
    partial: (index, turn) =>
      void write((d) =>
        targets
          ? { trials: update(d, index, (r) => ({ ...r, result: turn })) }
          : { pending: d.pending && { ...d.pending, turn } }
      ),
    finish: (index, turn) =>
      write((d) => {
        const done = turn.status === "done";
        const end = !targets || index === targets.length - 1;
        const batch = options.autoBatch;
        const remaining = batch?.targets.slice(index + Number(done));
        const retryText = remaining?.length
          ? "/preview " + remaining.join(", ")
          : undefined;
        return {
          unsynced: [...(d.unsynced ?? []), turn],
          ...(targets
            ? {
                trials: update(d, index, (r) => ({
                  ...r,
                  status:
                    turn.error === "resultUnknown" ? "unknown" : turn.status,
                  result: turn,
                  marked: done ? false : r.marked,
                  note: done ? undefined : r.note
                }))
              }
            : { pending: undefined }),
          ...(done && clear
            ? {
                [clear]: "",
                ...(clear === "template" && d.mode === "template"
                  ? { mode: "chat" as const }
                  : {})
              }
            : {}),
          ...(batch && retryText
            ? {
                chat: retryText,
                remainingPreview: {
                  text: retryText,
                  rules: batch.rules,
                  note: batch.note
                }
              }
            : done && batch && d.remainingPreview?.text === d.chat
              ? { chat: "", remainingPreview: undefined }
              : done && clear === "chat"
                ? { remainingPreview: undefined }
                : {}),
          ...(done && end && usedImages && !d.pinned ? { imageIds: [] } : {}),
          ...(done && end && targets
            ? { trialImages: false, trialReferences: false }
            : {})
        };
      })
  };
}
