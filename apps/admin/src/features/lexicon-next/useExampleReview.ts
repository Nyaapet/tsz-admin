import { useEffect, useState, useRef } from "react";
import { HttpError, type AskExampleCandidate } from "@tsz/api-client";
import type {
  NextAgentResult,
  ExampleAssistantInput,
  ExampleAssistantResponse,
  ExampleValue
} from "@tsz/types";
import { normalizeSentenceSurface } from "@/features/sentences/associationModel";
import { compareExamples, sentenceLevels } from "./sentenceModel";

export type ConfiguredExample = ExampleValue & { id: string };
type Version = {
  value: ExampleValue;
  checkTranslation: boolean;
  kind: "manual" | "ai";
};
type RowState = {
  excluded?: boolean;
  editing?: ExampleValue;
  versions: Version[];
  question?: string;
  revision?: number;
  pending?: string;
  error?: "review_unknown" | "review_stale" | "review_limit" | "review_failed";
  turns?: { question: string; response: ExampleAssistantResponse }[];
  proposal?: ExampleValue;
};
type Session = {
  id?: string;
  active?: number;
  rows: Record<number, RowState>;
  preview?: boolean;
};
const empty: RowState = { versions: [] };
export function validExample(value: ExampleValue) {
  return (
    !!value.text.trim() &&
    sentenceLevels.includes(value.level) &&
    [value.text, value.translation].every(
      (v) => Array.from(v.trim()).length <= 500 && !/\p{Cc}/u.test(v)
    )
  );
}

export function useExampleReview(
  result: NextAgentResult | undefined,
  configured: ConfiguredExample[],
  disabled: boolean,
  entryId: string,
  input?: ExampleAssistantInput["generation"],
  source?: string,
  ask?: AskExampleCandidate
) {
  const id = result?.run_id;
  const [state, setState] = useState<Session>({ id, rows: {} });
  const session: Session = state.id === id ? state : { id, rows: {} };
  if (state.id !== id) setState(session);
  function patch(update: Partial<Session>) {
    setState((old) => (old.id === id ? { ...old, ...update } : old));
  }
  const requests = useRef(new Map<number, AbortController>());
  useEffect(() => {
    const running = requests.current;
    return () => {
      running.forEach((c) => c.abort());
      running.clear();
    };
  }, [id]);
  const existing = new Map(
    configured.map((row) => [normalizeSentenceSurface(row.text), row])
  );
  const seen = new Set<string>();
  const rows = (result?.proposals.examples ?? [])
    .map((example, index) => {
      const data = session.rows[index] ?? empty;
      const version = data.versions.at(-1);
      const original: ExampleValue = {
        text: example.text,
        level: example.level,
        translation:
          result?.proposals.translations.find((t) => t.example === index)
            ?.text ?? ""
      };
      const current = version?.value ?? original;
      const key = normalizeSentenceSurface(current.text);
      const invalid = example.sense !== 0 || !validExample(current);
      const duplicate = existing.has(key)
        ? "existing"
        : seen.has(key)
          ? "batch"
          : undefined;
      if (!invalid) seen.add(key);
      const selectable = !invalid && !duplicate;
      const selected = selectable && !data.excluded;
      function update(changes: Partial<RowState>) {
        setState((old) =>
          old.id !== id
            ? old
            : {
                ...old,
                rows: {
                  ...old.rows,
                  [index]: { ...(old.rows[index] ?? empty), ...changes }
                }
              }
        );
      }
      function replace(versions: Version[]) {
        update({
          versions,
          editing: undefined,
          proposal: undefined,
          revision: (data.revision ?? 0) + 1,
          error: undefined
        });
        patch({ active: undefined });
      }
      function apply(value: ExampleValue, kind: Version["kind"]) {
        if (disabled || !validExample(value)) return;
        const next = {
          ...value,
          text: value.text.trim(),
          translation: value.translation.trim()
        };
        if (
          next.text === current.text &&
          next.level === current.level &&
          next.translation === current.translation
        ) {
          update({ editing: undefined });
          patch({ active: undefined });
          return;
        }
        const checkTranslation =
          !!next.translation &&
          next.translation === current.translation &&
          (next.text !== current.text || !!version?.checkTranslation);
        replace([...data.versions, { value: next, kind, checkTranslation }]);
      }
      const canAsk =
        !!source &&
        !!ask &&
        !disabled &&
        !data.pending &&
        !data.editing &&
        !data.proposal;
      async function send() {
        const question = data.question?.trim();
        if (
          !canAsk ||
          !question ||
          !ask ||
          !input ||
          !source ||
          requests.current.has(index)
        )
          return;
        const controller = new AbortController();
        requests.current.set(index, controller);
        const request_id = crypto.randomUUID();
        const { force_refresh: _refresh, ...generation } = input;
        const turns = data.turns ?? [];
        const candidate_revision = data.revision ?? 0;
        update({ pending: request_id, error: undefined });
        try {
          const response = await ask(
            entryId,
            {
              generation,
              request_id,
              source_run_id: source,
              candidate_revision,
              target: { index },
              current,
              question,
              history: turns.slice(-3).flatMap((turn) => [
                { role: "user" as const, content: turn.question },
                {
                  role: "assistant" as const,
                  content: Array.from(
                    turn.response.answer +
                      (turn.response.changes.length
                        ? " " + JSON.stringify(turn.response.changes)
                        : "")
                  )
                    .slice(0, 2000)
                    .join("")
                }
              ])
            },
            controller.signal
          );
          if (controller.signal.aborted) return;
          const proposal = { ...current };
          for (const change of response.changes)
            proposal[change.field] = change.after;
          update({
            pending: undefined,
            turns: [...turns, { question, response }],
            question: "",
            proposal: response.changes.length ? proposal : undefined
          });
        } catch (e) {
          if (!controller.signal.aborted)
            update({
              pending: undefined,
              error:
                e instanceof HttpError && e.status === 429
                  ? "review_limit"
                  : e instanceof HttpError && e.status === 409
                    ? "review_stale"
                    : e instanceof HttpError && e.status === 503
                      ? "review_unknown"
                      : "review_failed"
            });
        } finally {
          if (requests.current.get(index) === controller)
            requests.current.delete(index);
        }
      }
      return {
        index,
        original,
        current,
        version,
        data,
        invalid,
        duplicate,
        retained: existing.get(key),
        selectable,
        selected,
        apply,
        update,
        active: session.active === index,
        askAvailable: !!ask,
        canAsk,
        send,
        toggle: () =>
          patch({ active: session.active === index ? undefined : index }),
        stop: () => {
          requests.current.get(index)?.abort();
          requests.current.delete(index);
          update({ pending: undefined, error: "review_unknown" });
        },
        select: (checked: boolean) => update({ excluded: !checked }),
        edit: () => {
          patch({ active: index });
          update({ editing: data.editing ?? current });
        },
        cancel: () => {
          update({ editing: undefined });
          patch({ active: undefined });
        },
        undo: () => replace(data.versions.slice(0, -1)),
        restore: () => replace([]),
        checked: () =>
          replace([
            ...data.versions,
            { value: current, kind: "manual", checkTranslation: false }
          ])
      };
    })
    .sort((a, b) => compareExamples(a.current, b.current));
  const selected = rows.filter((row) => row.selected);
  const busy = rows.some((r) => r.data.pending);
  const waiting = rows.filter(
    (r) =>
      r.data.editing ||
      r.data.proposal ||
      (r.selected && r.version?.checkTranslation)
  ).length;
  const dirty = rows.some(
    (r) =>
      r.data.excluded ||
      r.version ||
      r.data.editing ||
      r.data.pending ||
      r.data.turns?.length ||
      r.data.question?.trim()
  );
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  // Rebuild translation indexes after filtering and sorting, never use display order as source identity.
  function proposals() {
    return {
      examples: selected.map(({ current: { text, level } }) => ({
        sense: 0,
        text,
        level
      })),
      translations: selected.flatMap(({ current: { translation } }, example) =>
        translation ? [{ example, text: translation }] : []
      )
    };
  }
  return {
    rows,
    selected,
    dirty,
    busy,
    waiting,
    disabled,
    proposals,
    preview: session.preview,
    showPreview: (preview: boolean) => patch({ preview }),
    reset: () => {
      requests.current.forEach((c) => c.abort());
      requests.current.clear();
      setState({ id, rows: {} });
    }
  };
}
export type ExampleReview = ReturnType<typeof useExampleReview>;
export type ExampleRow = ExampleReview["rows"][number];
