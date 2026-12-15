import {
  inspectionIntent,
  inspectionSkills,
  inspectEntry,
  InspectionChanged,
  type Inspection,
  type InspectionKind
} from "./entryInspection";
import type { StudioSelection } from "./usage";
import dayjs from "dayjs";
import { useLayoutEffect, useRef, useState } from "react";
import { HttpError, type EntryState } from "@tsz/api-client";
import { lexiconWorkspace } from "@/lib/auth";
import { findEntries, type Selection } from "./EntrySource";
import {
  entryAnswer,
  entryLabel,
  isStatusTurn,
  statusIntent,
  statusSource,
  uniqueEntry,
  type EntryTarget,
  type StatusIntent
} from "./entryStatus";
import type { Reference, Thread, Turn } from "./model";
import { useStudioT } from "./messages";

type Query = {
  intent: StatusIntent;
  targets?: EntryTarget[];
  question?: string;
  clear?: boolean;
  reference?: Reference;
  refresh?: Turn;
  confirm?: string[];
  preview?: boolean;
  onAccepted?: () => void;
};
type Snapshot = {
  thread: string;
  targets: EntryTarget[];
  rows: EntryState[];
  inspection?: Inspection;
  time: string;
  text: string;
};
type LookupState = {
  pending?: boolean;
  picker?: Selection;
  error?:
    | "inspectionDenied"
    | "inspectionFailed"
    | "inspectionChanged"
    | "statusDenied"
    | "statusFailed"
    | "statusSession"
    | "statusMissing"
    | "statusLimit";
  unlinked?: string[];
  query?: Query;
  focus?: EntryTarget;
  rows?: Map<string, EntryState | undefined>;
  latest?: Turn;
};

// Keep query identities in this page, outside the private document and the model input.
export function useEntryStatus(
  thread: Thread,
  selection: StudioSelection,
  startReview: () => AbortController | undefined,
  showChat: () => void,
  append: (turn: Turn, clear: boolean) => void
) {
  const t = useStudioT();
  const id = thread.id;
  const [bindings] = useState(
    () => new WeakMap<Reference, { thread: string; target: EntryTarget }>()
  );
  const [answers] = useState(() => new WeakMap<Turn, Snapshot>());
  const [focusByThread] = useState(() => new Map<string, EntryTarget>());
  const [state, setState] = useState<LookupState>({});
  const request = useRef<symbol | undefined>(undefined);
  useLayoutEffect(() => {
    setState({ focus: focusByThread.get(id) });
    return () => {
      request.current = undefined;
    };
  }, [id, focusByThread]);

  function targetOf(ref: Reference) {
    const b = bindings.get(ref);
    return b?.thread === id ? b.target : undefined;
  }
  function original(turn: Turn) {
    const s = answers.get(turn);
    return s?.thread === id ? s : undefined;
  }
  const associated = thread.references.flatMap((ref) => targetOf(ref) ?? []);
  const linked = Array.from(
    new Map(associated.map((row) => [row.id, row])).values()
  );
  const unlinked = thread.references.filter(
    (r) => !targetOf(r) && entryLabel(r.name)
  );
  const last = thread.turns.at(-1);
  const lastStatus = last && isStatusTurn(last);

  function cancel() {
    request.current = undefined;
    setState(({ focus, rows, latest }) => ({ focus, rows, latest }));
  }
  function clearFocus() {
    focusByThread.delete(id);
    request.current = undefined;
    setState(({ rows, latest }) => ({ rows, latest }));
  }
  function referencesChanged(
    next: Reference[],
    added?: EntryTarget,
    edited?: number
  ) {
    if (edited !== undefined) {
      const old = thread.references[edited];
      const target = old && targetOf(old);
      if (target && next[edited])
        bindings.set(next[edited], { thread: id, target });
    }
    const focus = state.focus;
    if (
      focus &&
      linked.some((row) => row.id === focus.id) &&
      !next.some((ref) => targetOf(ref)?.id === focus.id)
    )
      clearFocus();
    else cancel();
    if (added) {
      const ref = next[next.length - 1]!;
      const target = { ...added, referenceVersion: added.revision };
      bindings.set(ref, { thread: id, target });
      void lookup({
        intent: {},
        targets: [target],
        reference: ref,
        preview: true
      });
    }
  }

  function openPicker(q: Query, picker: Selection) {
    setState(({ rows, focus, latest }) => ({
      rows,
      focus,
      latest,
      query: q,
      picker
    }));
  }
  async function lookup(q: Query) {
    const token = Symbol();
    request.current = token;
    const { intent } = q;
    if (q.confirm?.length) {
      const selected = q.targets?.map((r) => r.id) ?? [];
      const total = selected.length + q.confirm.length;
      openPicker(q, {
        word: q.confirm[0],
        reconnect: true,
        scope:
          total > 1
            ? { current: selected.length + 1, total, selected }
            : undefined
      });
      return;
    }
    setState(({ rows, focus, latest }) => ({
      pending: true,
      query: q,
      rows,
      focus,
      latest
    }));
    let targets = q.targets;
    try {
      if (!targets?.length) {
        const { word } = intent;
        const results = word ? await findEntries(word) : undefined;
        if (request.current !== token) return;
        const exact =
          word && results
            ? uniqueEntry(word, results.items, results.pagination?.total)
            : undefined;
        if (!exact) {
          openPicker(q, {
            word,
            results,
            choices:
              !word && q.question && !intent.choose && linked.length > 1
                ? linked
                : undefined
          });
          return;
        }
        targets = [exact];
      }
      const rows = await lexiconWorkspace.entryStates(targets.map((r) => r.id));
      if (request.current !== token) return;
      if (!rows) throw new Error("entry-states unavailable");
      const single = targets.length === 1 ? targets[0] : undefined;
      if (
        single &&
        (intent.inspect || (!q.question && !q.refresh)) &&
        !rows.length
      ) {
        setState({
          query: { ...q, targets },
          focus: state.focus,
          error: "statusMissing"
        });
        return;
      }
      const inspection =
        intent.inspect && single && rows[0]
          ? await inspectEntry(
              lexiconWorkspace,
              intent.inspect,
              rows[0],
              () => request.current === token,
              intent
            )
          : undefined;
      if (request.current !== token) return;
      if (single && q.reference && rows.length)
        bindings.set(q.reference, { thread: id, target: single });
      // Refreshes belong to their original object and do not silently redirect follow-ups.
      const focus =
        q.preview || q.refresh
          ? state.focus
          : single && rows.length
            ? single
            : undefined;
      if (focus) focusByThread.set(id, focus);
      else focusByThread.delete(id);
      const checked = new Map(
        targets.map(
          ({ id }) => [id, rows.find((row) => row.entry_id === id)] as const
        )
      );
      for (const target of focus ? [focus, ...linked] : linked) {
        if (!checked.has(target.id) && state.rows?.has(target.id))
          checked.set(target.id, state.rows.get(target.id));
      }
      if (!q.question && !q.refresh) {
        setState({ rows: checked, focus });
        return;
      }
      const time = dayjs().format("YYYY-MM-DD HH:mm:ss");
      const text =
        inspection && single
          ? [
              single.headword +
                " · " +
                t(inspectionSkills[inspection.kind].label) +
                " · v" +
                inspection.draft,
              t(inspection.summary),
              t("statusTime", { time })
            ].join("\n")
          : entryAnswer(t, targets, rows, intent, time);
      const turn: Turn = q.refresh ?? {
        mode: "chat",
        status: "done",
        scope: "exclude",
        remember: false,
        sources: [statusSource, ...targets.map((row) => row.headword)],
        question: q.question!,
        answer: text
      };
      answers.set(turn, { thread: id, targets, rows, text, time, inspection });
      setState({ rows: checked, focus, latest: turn });
      if (!q.refresh) {
        append(turn, !!q.clear);
        q.onAccepted?.();
      }
    } catch (e) {
      if (request.current !== token) return;
      const code = e instanceof HttpError ? e.status : undefined;
      setState({
        focus: state.focus,
        query: { ...q, targets },
        error:
          code === 401
            ? "statusSession"
            : code === 404
              ? "statusMissing"
              : code === 403
                ? intent.inspect
                  ? "inspectionDenied"
                  : "statusDenied"
                : intent.inspect
                  ? code === 409 || e instanceof InspectionChanged
                    ? "inspectionChanged"
                    : "inspectionFailed"
                  : "statusFailed"
      });
    }
  }

  function intentFor(text: string) {
    const intent = inspectionIntent(text) ?? statusIntent(text);
    if (
      intent?.follow &&
      !state.focus &&
      !lastStatus &&
      (last || (!linked.length && !unlinked.length))
    )
      return;
    return intent;
  }
  function ask(
    question: string,
    clear: boolean,
    intent = intentFor(question),
    onAccepted?: () => void
  ) {
    if (!intent) return false;
    if (intent.inspect && intent.choose) {
      request.current = undefined;
      openPicker(
        { question, intent, clear, onAccepted },
        intent.words?.length
          ? { word: intent.words[0] }
          : { choices: linked.length > 1 ? linked : undefined }
      );
      return true;
    }
    if (intent.words) {
      const words = intent.words;
      if (words.length > 8) {
        request.current = undefined;
        setState(({ focus, rows, latest }) => ({
          focus,
          rows,
          latest,
          error: "statusLimit"
        }));
        return true;
      }
      const matched = words.flatMap(
        (word) => uniqueEntry(word, linked, linked.length) ?? []
      );
      // When any name is ambiguous, confirm the entire requested scope in order.
      const allMatched = matched.length === words.length && !unlinked.length;
      void lookup({
        question,
        onAccepted,
        intent,
        clear,
        targets: allMatched ? matched : undefined,
        confirm: allMatched ? undefined : words
      });
      return true;
    }
    if (
      !intent.word &&
      !intent.choose &&
      unlinked.length &&
      (intent.all || !state.focus)
    ) {
      request.current = undefined;
      setState(({ rows, focus, latest }) => ({
        rows,
        focus,
        latest,
        unlinked: unlinked.map((ref) => entryLabel(ref.name)!.word)
      }));
      return true;
    }
    let targets: EntryTarget[] | undefined;
    if (!intent.word && !intent.choose) {
      if (intent.all) targets = linked;
      else if (state.focus) targets = [state.focus];
      else if (linked.length === 1 && !(intent.follow && lastStatus))
        targets = linked;
    }
    void lookup({ question, intent, targets, clear, onAccepted });
    return true;
  }
  function check(ref?: Reference) {
    if (!ref) {
      void lookup({ intent: {} });
      return;
    }
    const target = targetOf(ref);
    const label = entryLabel(ref.name);
    if (!target && !label) return;
    void lookup({
      intent: {},
      reference: ref,
      preview: !!target,
      targets: target ? [target] : undefined,
      confirm: target ? undefined : [label!.word]
    });
  }
  function repeat(turn: Turn) {
    const snapshot = original(turn);
    const targets = snapshot?.targets;
    const parsed = inspectionIntent(turn.question);
    // Names are only prompts for explicit selection. Do not infer IDs from saved text.
    const confirm = targets ? undefined : turn.sources.slice(1);
    if (!targets && !confirm?.length) return;
    void lookup({
      refresh: turn,
      targets,
      confirm,
      intent: snapshot?.inspection
        ? {
            inspect: snapshot.inspection.kind,
            versions: parsed?.versions,
            versionRoles: parsed?.versionRoles
          }
        : (parsed ?? statusIntent(turn.question) ?? {})
    });
  }
  function choose(row: EntryTarget) {
    const q = state.query;
    if (!q) return;
    if (q.reference && linked.some((r) => r.id === row.id)) return;
    const label = q.reference && entryLabel(q.reference.name);
    const target = label ? { ...row, referenceVersion: label.version } : row;
    void lookup({
      ...q,
      targets: [...(q.targets ?? []), target],
      confirm: q.confirm?.slice(1)
    });
  }
  function inspect(kind: InspectionKind, ref?: Reference) {
    if (ref) showChat();
    const intent = { inspect: kind };
    const question = t(inspectionSkills[kind].label);
    const target = ref ? targetOf(ref) : undefined;
    if (target) void lookup({ intent, question, targets: [target] });
    else ask(question, false, intent);
  }
  return {
    state,
    selection,
    startReview,
    inspect,
    linkedIds: linked.map((row) => row.id),
    multiple: linked.length > 1,
    hasNamesake: (target: EntryTarget) =>
      linked.some((r) => r.id !== target.id && r.headword === target.headword),
    showFocus: !!state.focus && !linked.some((r) => r.id === state.focus?.id),
    original,
    ask,
    intentFor,
    check,
    referencesChanged,
    targetOf,
    repeat,
    cancel,
    clearFocus,
    choose,
    refreshFocus: () => {
      if (state.focus)
        void lookup({ intent: {}, targets: [state.focus], preview: true });
    },
    retry: () => {
      if (state.query) void lookup(state.query);
    }
  };
}
export type EntryStatus = ReturnType<typeof useEntryStatus>;
