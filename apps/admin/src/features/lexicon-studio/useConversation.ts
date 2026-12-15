import type { LocalImage } from "./images";
import { requestInput, type StudioSelection } from "./usage";
import { HttpError, RequestTimeoutError } from "@tsz/api-client";
import { useEffect, useRef, useState } from "react";
import type { NextStudioChatInput, NextStudioContext } from "@tsz/types";
import { scopeOf, type VersionRef, type Thread, type Turn } from "./model";
import { auditPreview } from "./graded";
export type Checkpoints = {
  start: (index: number, requestId: string, turn: Turn) => Promise<void>;
  partial: (index: number, turn: Turn) => void;
  finish: (index: number, turn: Turn) => Promise<void>;
};
export type StudioChat = (
  input: NextStudioChatInput,
  delta: (text: string) => void,
  signal: AbortSignal,
  onContext?: (e: NextStudioContext) => void
) => Promise<string>;
const errors: Record<string, NonNullable<Turn["error"]>> = {
  output_limit: "outputLimit",
  answer_too_long: "answerTooLong",
  generation_timeout: "generationTimeout",
  context_limit: "contextLimit",
  model_incomplete: "incomplete",
  provider_error: "providerFailed",
  invalid_output: "invalidOutput",
  result_unknown: "resultUnknown"
};
function failure(error: unknown): Turn["error"] {
  if (error instanceof HttpError) {
    if (error.status === 429) return "rateLimited";
    if (error.meta?.code === "context_limit") return "contextLimit";
    if (error.status === 422 || error.status === 413) return "invalidRequest";
    if (error.status === 504) return "generationTimeout";
  }
  if (error instanceof RequestTimeoutError) return "generationTimeout";
  if (
    error instanceof Error &&
    error.name === "LexiconStudioStreamError" &&
    "code" in error &&
    typeof error.code === "string" &&
    Object.hasOwn(errors, error.code)
  )
    return errors[error.code];
  return "resultUnknown";
}
export function canContinue(turn: Turn) {
  return (
    turn.status !== "done" &&
    !!turn.answer.trim() &&
    Array.from(turn.answer).length <= 32000 &&
    turn.error !== "invalidPreview"
  );
}
async function referenceHash(thread: Thread) {
  if (!thread.references.length) return "";
  if (!crypto.subtle) return undefined;
  const bytes = new TextEncoder().encode(JSON.stringify(thread.references));
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))
  ).join("-");
}
export function useConversation(
  chat: StudioChat,
  append: (id: string, turn: Turn, replaceIndex?: number) => void
) {
  const active = useRef<AbortController | null>(null);
  const timings = useRef(new Map<string, number>());
  const [running, setRunning] = useState<string>();
  const [live, setLive] = useState<{
    threadId: string;
    images: LocalImage[];
    question: string;
    mode: Turn["mode"];
    answer: string;
    index: number;
    total: number;
    graded: boolean;
    context?: NextStudioContext;
    replaceIndex?: number;
  }>();
  const [blocked, setBlocked] = useState<
    "contextLimit" | "restoreReferences" | "flashRequired"
  >();
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    []
  );
  // Explicit content reviews share the composer lock, but must not enter
  // the normal chat history or inherit its attachments.
  function startReview(threadId: string) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRunning(threadId);
    controller.signal.addEventListener(
      "abort",
      () => {
        if (active.current !== controller) return;
        active.current = null;
        setRunning(undefined);
      },
      { once: true }
    );
    return controller;
  }
  async function send(
    thread: Thread,
    questions: string[],
    mode: Turn["mode"],
    {
      images = [],
      selection,
      replaceIndex,
      separatePinned = false,
      versionRef,
      checkpoints
    }: {
      images?: LocalImage[];
      selection?: StudioSelection;
      replaceIndex?: number;
      separatePinned?: boolean;
      versionRef?: VersionRef;
      checkpoints?: Checkpoints;
    } = {}
  ) {
    if (active.current) return;
    if (images.length && selection?.model === "deepseek-v4-pro") {
      setBlocked("flashRequired");
      return;
    }
    const prior =
      replaceIndex === undefined ? undefined : thread.turns[replaceIndex];
    const context = prior
      ? { ...thread, turns: thread.turns.slice(0, replaceIndex) }
      : thread;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setRunning(thread.id);
    setBlocked(undefined);
    try {
      const hash = thread.references.length ? await referenceHash(thread) : "";
      if (
        prior &&
        ((hash === undefined && thread.references.length > 0) ||
          (prior.referenceHash !== undefined && prior.referenceHash !== hash) ||
          JSON.stringify(prior.sources) !==
            JSON.stringify(thread.references.map((r) => r.name)) ||
          JSON.stringify(prior.images?.map((i) => i.id) ?? []) !==
            JSON.stringify(images.map((i) => i.id)))
      ) {
        setBlocked("restoreReferences");
        return;
      }
      for (const [index, question] of questions.entries()) {
        if (signal.aborted) break;
        const prefix = prior?.answer ?? "";
        let body: NextStudioChatInput;
        try {
          body = requestInput(
            context,
            question,
            mode,
            images,
            prior,
            separatePinned,
            selection
          );
        } catch {
          setBlocked("contextLimit");
          return;
        }
        const { instructions, request_id: requestId } = body;
        const graded = !!body.graded;
        let contextInfo: NextStudioContext | undefined;
        let answer = prefix;
        const report = () =>
          setLive({
            threadId: thread.id,
            images,
            question,
            answer,
            mode,
            index: index + 1,
            total: questions.length,
            graded,
            context: contextInfo,
            replaceIndex
          });
        report();
        const turn: Turn = {
          ...(separatePinned
            ? {
                runId: requestId,
                scope: prior
                  ? scopeOf(prior)
                  : mode === "preview"
                    ? "exclude"
                    : "history",
                instruction: prior?.instruction,
                draftId: prior ? prior.draftId : thread.draftId,
                versionRef: prior ? prior.versionRef : versionRef
              }
            : {}),
          question,
          answer,
          mode,
          status: "done",
          sources: thread.references.map((r) => r.name),
          referenceHash: hash,
          ...(images.length
            ? { images: images.map(({ id, name }) => ({ id, name })) }
            : {}),
          rules: instructions,
          ...(graded ? { graded: true } : {}),
          remember: prior?.remember
        };
        if (checkpoints) await checkpoints.start(index, requestId, turn);
        if (active.current !== controller) return;
        let lastUpdate = 0;
        try {
          if (signal.aborted) throw new Error("stopped");
          const started = performance.now();
          const response = await chat(
            body,
            (delta) => {
              if (!signal.aborted) {
                if (separatePinned && !timings.current.has(requestId)) {
                  timings.current.set(
                    requestId,
                    Math.max(0, Math.round(performance.now() - started))
                  );
                  if (timings.current.size > 500)
                    timings.current.delete(
                      timings.current.keys().next().value!
                    );
                }
                answer += delta;
                if (checkpoints && Date.now() - lastUpdate >= 750) {
                  lastUpdate = Date.now();
                  checkpoints.partial(index, { ...turn, answer });
                }
                report();
              }
            },
            signal,
            (info) => {
              if (!signal.aborted) {
                turn.context = info;
                contextInfo = info;
                report();
              }
            }
          );
          if (!signal.aborted) answer = prefix + response;
          if (graded && !auditPreview(answer, question).valid) {
            turn.status = "failed";
            turn.error = "invalidPreview";
          }
        } catch (e) {
          turn.status = "failed";
          turn.error = failure(e);
        }
        if (active.current !== controller) return;
        if (signal.aborted) {
          turn.status = "stopped";
          delete turn.error;
        }
        if (separatePinned && turn.status !== "done" && !prior)
          turn.scope = "exclude";
        const next = { ...turn, answer };
        if (checkpoints) await checkpoints.finish(index, next);
        if (active.current !== controller) return;
        if (prior) append(thread.id, next, replaceIndex);
        else append(thread.id, next);
        if (turn.status !== "done") break;
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLive(undefined);
        setRunning(undefined);
      }
    }
  }
  async function resume(
    thread: Thread,
    index: number,
    images: LocalImage[] = [],
    selection?: StudioSelection
  ) {
    const previous = thread.turns[index];
    if (!previous || !canContinue(previous)) return;
    await send(thread, [previous.question], previous.mode, {
      images,
      replaceIndex: index,
      selection,
      separatePinned: true
    });
  }
  return {
    send,
    startReview,
    resume,
    live,
    firstToken: (id: string) => timings.current.get(id),
    running,
    blocked,
    clearBlocked: () => setBlocked(undefined),
    stop: () => active.current?.abort()
  };
}
