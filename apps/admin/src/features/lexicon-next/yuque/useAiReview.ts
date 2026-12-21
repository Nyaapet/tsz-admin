import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction
} from "react";
import { useEditableLevels } from "../preA1";
import { defaultSelection } from "../../lexicon-studio/usage";
import type { StudioChat } from "../../lexicon-studio/useConversation";
import type { Decisions, ImportRow, Panel } from "./merge";
import type { YuqueDocument } from "./parseDocument";
import {
  reviewItems,
  reviewRequest,
  reviewBatches,
  readSuggestions,
  availablePicks,
  currentSuggestion,
  chosenValue,
  type Suggestions
} from "./aiReview";

type Context = {
  doc: YuqueDocument;
  full: { rows: ImportRow[] };
  selected: Panel[];
};
export function useAiReview(
  context: Context | undefined,
  chat: StudioChat | undefined,
  choices: Decisions,
  decide: Dispatch<SetStateAction<Decisions>>,
  enabled: boolean,
  source?: string
) {
  const levels = useEditableLevels();
  const [selection, setSelection] = useState(defaultSelection);
  const [answers, setAnswers] = useState<Suggestions>({});
  const [batchPicks, setBatchPicks] = useState<Decisions>({});
  const [running, setRunning] = useState(false);
  const [issue, setIssue] = useState<
    "y_aiFailed" | "y_aiPartial" | "y_aiLimit"
  >();
  const active = useRef<AbortController | null>(null);
  const items = context
    ? reviewItems(context.doc, context.full.rows, context.selected)
    : [];
  const byKey = new Map(items.map((item) => [item.key, item]));
  const picks = availablePicks(items, answers, choices, levels);
  const pending = items.filter((i) => !chosenValue(i.key, choices));
  const remaining = pending.filter((i) => !picks[i.key]);
  const examples = pending.filter((i) => i.input.text).length;
  const ready = Object.keys(picks).length;

  useLayoutEffect(() => {
    if (!enabled || !source) {
      active.current?.abort();
      active.current = null;
      setRunning(false);
    }
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [enabled, source]);

  function cancel() {
    active.current?.abort();
    active.current = null;
    setRunning(false);
  }
  function clearBatch() {
    setBatchPicks({});
  }
  function restore(saved: Suggestions = {}) {
    clearBatch();
    cancel();
    setAnswers(saved);
    setIssue(undefined);
  }
  async function run() {
    if (!enabled || !source || !chat || active.current || !remaining.length)
      return;
    const controller = new AbortController();
    active.current = controller;
    setRunning(true);
    setIssue(undefined);
    let incomplete = false;
    try {
      for (const batch of reviewBatches(remaining)) {
        const answer = await chat(
          reviewRequest(batch, selection, levels),
          () => {},
          controller.signal
        );
        if (controller.signal.aborted) return;
        const received = readSuggestions(answer, batch, levels);
        setAnswers((prev) => ({ ...prev, ...received }));
        if (Object.keys(received).length !== batch.length) incomplete = true;
      }
      if (incomplete) setIssue("y_aiPartial");
    } catch (error) {
      if (!controller.signal.aborted)
        setIssue(error instanceof RangeError ? "y_aiLimit" : "y_aiFailed");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRunning(false);
      }
    }
  }
  function adopt() {
    setBatchPicks(picks);
    decide((prev) => ({
      ...prev,
      ...availablePicks(items, answers, prev, levels)
    }));
  }
  const reversible = Object.keys(batchPicks).filter(
    (key) => choices[key] === batchPicks[key]
  );
  function undoBatch() {
    decide((prev) => {
      const next = { ...prev };
      for (const key of reversible)
        if (next[key] === batchPicks[key]) next[key] = "";
      return next;
    });
    clearBatch();
  }
  function suggestion(key: string) {
    const item = byKey.get(key);
    if (!item) return;
    return currentSuggestion(item, answers, levels);
  }
  return {
    batchCount: reversible.length,
    undoBatch,
    clearBatch,
    selection,
    setSelection,
    answers,
    restore,
    running,
    issue,
    enabled,
    run,
    cancel,
    picks,
    ready,
    remaining: remaining.length,
    examples,
    subcategories: pending.length - examples,
    adopt,
    suggestion
  };
}
