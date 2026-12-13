import type { FormReviewKey } from "./formReviewMessages";
import { useEffect, useRef, useState } from "react";
import { HttpError, type AskFormCandidate } from "@tsz/api-client";
import { convertDictionaryToUnified } from "@tsz/shared";
import type {
  AssistantCandidateForm as Form,
  AssistantCandidatePos,
  FormAssistantResponse,
  FormField,
  NextAgentInput
} from "@tsz/types";

type Turn = { question: string; response: FormAssistantResponse };
type Version = { form: Form; kind: "manual" | "ai" };
type Row = {
  versions: Version[];
  revision: number;
  turns: Turn[];
  question: string;
  pending?: string;
  error?: FormReviewKey;
  proposal?: Form;
  editing?: Form;
};
type Selection = { key: string; scope?: FormField };
type Session = { id: string; active?: Selection; rows: Record<string, Row> };
const empty: Row = { versions: [], revision: 0, turns: [], question: "" };

function validate(form: Form, headword: string): FormReviewKey | undefined {
  for (const side of ["uk", "us"] as const) {
    const { spelling, dict_phonetic: ipa } = form[side];
    if (
      !spelling.trim() ||
      spelling.length > 100 ||
      spelling !== spelling.trim()
    )
      return "review_invalid_spelling";
    if (
      ipa &&
      (ipa !== ipa.trim() ||
        ipa.length > 200 ||
        !convertDictionaryToUnified(ipa, spelling, side, "citation").ok)
    )
      return side === "uk" ? "review_invalid_uk" : "review_invalid_us";
  }
  if (
    form.form_type === "base" &&
    ![form.uk.spelling, form.us.spelling].some(
      (v) => v.toLowerCase() === headword.trim().toLowerCase()
    )
  )
    return "review_invalid_base";
}

export function useFormReview(
  entryId: string,
  input: NextAgentInput | undefined,
  source: string | undefined,
  originals: AssistantCandidatePos[],
  configured: AssistantCandidatePos[] | undefined,
  ask: AskFormCandidate | undefined,
  disabled: boolean
) {
  const id = JSON.stringify([
    entryId,
    input?.base_revision,
    input?.snapshot_id,
    input?.run_id
  ]);
  const [state, set] = useState<Session>({ id, rows: {} });
  const session: Session = state.id === id ? state : { id, rows: {} };
  if (state.id !== id) set(session);
  const requests = useRef(new Map<string, AbortController>());
  function reset() {
    requests.current.forEach((c) => c.abort());
    requests.current.clear();
    set({ id, rows: {} });
  }
  useEffect(() => {
    const pending = requests.current;
    return () => {
      pending.forEach((c) => c.abort());
      pending.clear();
    };
  }, [id]);
  const rows = Object.values(session.rows);
  const changed = rows.filter((r) => r.versions.length).length;
  const waiting = rows.filter((r) => r.proposal || r.editing).length;
  const busy = rows.some((r) => r.pending);
  const dirty = !!(changed || waiting);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function select(active?: Selection) {
    set((prev) => ({ ...(prev.id === id ? prev : session), active }));
  }
  function row(pos: string, original: Form) {
    const key = pos + ":" + original.form_type;
    const data = session.rows[key] ?? empty;
    const saved = configured
      ?.find((group) => group.pos === pos)
      ?.forms.find((item) => item.form_type === original.form_type);
    const current = data.versions.at(-1)?.form ?? saved ?? original;
    const active = session.active?.key === key ? session.active : undefined;
    function update(patch: Partial<Row>, expected?: string) {
      set((prev) => {
        if (prev.id !== id) return prev;
        const existing = prev.rows[key] ?? empty;
        if (expected && existing.pending !== expected) return prev;
        return {
          ...prev,
          rows: { ...prev.rows, [key]: { ...existing, ...patch } }
        };
      });
    }
    function replace(versions: Version[]) {
      requests.current.get(key)?.abort();
      requests.current.delete(key);
      update({
        versions,
        revision: data.revision + 1,
        pending: undefined,
        error: undefined,
        editing: undefined,
        proposal: undefined
      });
    }
    function apply(form: Form, kind: Version["kind"]) {
      if (disabled || !input) return;
      const error = validate(form, input.headword);
      if (error) {
        update({ error });
        return;
      }
      if (JSON.stringify(form) === JSON.stringify(current)) {
        update({ editing: undefined, proposal: undefined, error: undefined });
        return;
      }
      replace([...data.versions, { kind, form }]);
    }
    async function send(value: string) {
      const question = value.trim();
      if (
        !question ||
        !input ||
        !source ||
        !ask ||
        disabled ||
        requests.current.has(key)
      )
        return;
      const controller = new AbortController();
      requests.current.set(key, controller);
      const requestId = crypto.randomUUID();
      const { force_refresh: _refresh, ...generation } = input;
      update({ pending: requestId, error: undefined, question });
      try {
        const response = await ask(
          entryId,
          {
            request_id: requestId,
            source_run_id: source,
            generation,
            candidate_revision: data.revision,
            target: active?.scope
              ? { pos, form_type: original.form_type, ...active.scope }
              : { pos, form_type: original.form_type },
            current,
            question,
            history: data.turns
              .slice(-3)
              .flatMap(({ question: q, response: r }) => [
                { role: "user" as const, content: q },
                {
                  role: "assistant" as const,
                  content: (
                    r.answer +
                    (r.changes.length ? " " + JSON.stringify(r.changes) : "")
                  ).slice(0, 2000)
                }
              ])
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        let proposal = data.proposal;
        if (response.result_type === "proposal") {
          proposal = {
            ...current,
            uk: { ...current.uk },
            us: { ...current.us }
          };
          for (const c of response.changes)
            proposal[c.dialect][c.field] = c.after;
        }
        update(
          {
            question: "",
            turns: [...data.turns, { question, response }],
            pending: undefined,
            proposal
          },
          requestId
        );
      } catch (e) {
        if (!controller.signal.aborted)
          update(
            {
              pending: undefined,
              error:
                e instanceof HttpError &&
                (e.status === 503 || e.code === "idempotency_conflict")
                  ? "review_unknown"
                  : e instanceof HttpError && e.status === 409
                    ? "review_stale"
                    : e instanceof HttpError && e.status === 429
                      ? "review_limit"
                      : "review_failed"
            },
            requestId
          );
      } finally {
        if (requests.current.get(key) === controller)
          requests.current.delete(key);
      }
    }
    return {
      key,
      active,
      data,
      current,
      canAsk: !!source && !disabled,
      configured: !!saved && saved !== original,
      original,
      disabled,
      apply,
      send,
      update,
      open: (scope?: FormField) => select({ key, scope }),
      close: () => select(),
      edit: () => {
        select({ key });
        update({ editing: data.editing ?? current, error: undefined });
      },
      undo: () => replace(data.versions.slice(0, -1)),
      restore: () => replace([]),
      stop: () => {
        requests.current.get(key)?.abort();
        requests.current.delete(key);
        update({ pending: undefined });
      }
    };
  }
  const groups = originals.map((group) => ({
    pos: group.pos,
    rows: group.forms.map((form) => row(group.pos, form))
  }));
  const forms = groups.map((group) => ({
    pos: group.pos,
    forms: group.rows.map((item) => item.current)
  }));
  return {
    groups,
    forms,
    reset,
    dirty,
    busy,
    waiting,
    changed,
    active: session.active
  };
}
export type FormReview = ReturnType<typeof useFormReview>;
export type ReviewRow = FormReview["groups"][number]["rows"][number];
