import type { LocalImage } from "./images";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { HttpError, RequestTimeoutError } from "@tsz/api-client";
import { useEffect, useRef, useState } from "react";
import type { NextStudioChatInput, NextStudioContext } from "@tsz/types";
import {
  history,
  requirements,
  memoryOverflow,
  type Thread,
  type Turn
} from "./model";
import { auditPreview, gradedRequest, wordGuard } from "./graded";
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
  const [live, setLive] = useState<{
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
    "contextLimit" | "restoreReferences"
  >();
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    []
  );
  async function send(
    thread: Thread,
    questions: string[],
    mode: Turn["mode"],
    onCompleted?: (count: number) => void,
    images: LocalImage[] = [],
    replaceIndex?: number
  ) {
    if (active.current) return;
    const prior =
      replaceIndex === undefined ? undefined : thread.turns[replaceIndex];
    const context = prior
      ? { ...thread, turns: thread.turns.slice(0, replaceIndex) }
      : thread;
    const prompts = requirements(context);
    if (memoryOverflow(prompts)) {
      setBlocked("contextLimit");
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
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
        const instructions = prior?.rules ?? thread.rules;
        const graded =
          mode === "preview" &&
          (prior
            ? !!prior.graded
            : (thread.graded ?? gradedRequest(instructions, question)));
        // Derived from the current headword only, never persisted as a user preference.
        const guard = graded ? wordGuard(question) : undefined;
        const constraints =
          guard && !memoryOverflow([guard, ...prompts])
            ? [guard, ...prompts]
            : prompts;
        let contextInfo: NextStudioContext | undefined;
        let answer = prefix;
        const report = () =>
          setLive({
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
        try {
          const response = await chat(
            {
              context_report: true,
              request_id: newWordNodeId(),
              question,
              mode,
              history: history(context, questions.length > 1),
              instructions,
              ...(constraints.length ? { requirements: constraints } : {}),
              ...(prefix ? { continuation: prefix } : {}),
              ...(graded ? { graded: true } : {}),
              ...(images.length
                ? {
                    images: images.map(({ name, data_url }) => ({
                      name,
                      data_url
                    }))
                  }
                : {}),
              references: thread.references
            },
            (delta) => {
              if (!signal.aborted) {
                answer += delta;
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
        const next = { ...turn, answer };
        if (prior) append(thread.id, next, replaceIndex);
        else append(thread.id, next);
        if (turn.status !== "done") break;
        onCompleted?.(index + 1);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLive(undefined);
      }
    }
  }
  async function resume(
    thread: Thread,
    index: number,
    images: LocalImage[] = []
  ) {
    const previous = thread.turns[index];
    if (!previous || !canContinue(previous)) return;
    await send(
      thread,
      [previous.question],
      previous.mode,
      undefined,
      images,
      index
    );
  }
  return {
    send,
    resume,
    live,
    blocked,
    clearBlocked: () => setBlocked(undefined),
    stop: () => active.current?.abort()
  };
}
