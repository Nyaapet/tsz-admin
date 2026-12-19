import { maxBytes } from "../../lexicon-studio/extract";
import { useAiReview } from "./useAiReview";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { HttpError, validateRuntimeSchema } from "@tsz/api-client";
import type { NextDraft, NextEquivalentCatalog } from "@tsz/types";
import { lexiconStudio } from "@/lib/auth";
import type { GenerationProps } from "../useEntryGeneration";
import { prepare, convert } from "./youdao";
import type { YuqueDocument } from "./parseDocument";
import {
  buildImport,
  panels,
  panelOf,
  selectImport,
  type Panel,
  type Decisions,
  type ImportPlan,
  type ImportTarget
} from "./merge";
import { detectYuque, type YuqueLink } from "./source";
import {
  additions,
  reviewDocument,
  undoDraft,
  getProgress,
  initialView,
  type Edits,
  type UndoStep,
  type Progress
} from "./review";
import type { yuqueMessages } from "./messages";

export type Importer = Omit<
  ImportTarget,
  "draft" | "catalog" | "sections" | "target" | "medium" | "tags"
> & {
  apply: (plan: ImportPlan) => void;
  dirty?: boolean;
  persisted?: NextDraft;
  save?: () => Promise<boolean>;
  undo?: (draft: NextDraft, ids: string[]) => void;
  savedImport?: { source: NextDraft; revision: number };
};
export type Loaded = {
  link: YuqueLink;
  doc: YuqueDocument;
  digest: string;
  tags?: NextEquivalentCatalog;
  tagError: boolean;
  snapshot: string;
};
type State = {
  link: YuqueLink;
  reading: boolean;
  loaded?: Loaded;
  error?: keyof typeof yuqueMessages;
};
async function readSource(link: YuqueLink, signal: AbortSignal) {
  if (!link.file) {
    const data = await lexiconStudio.yuque({ url: link.url }, signal);
    return { data, hashInput: new TextEncoder().encode(data.body_html) };
  }
  const [{ readOffice }, bytes] = await Promise.all([
    import("./officeDocument"),
    link.file.arrayBuffer()
  ]);
  signal.throwIfAborted();
  const data = await readOffice(link.file.name, new Uint8Array(bytes));
  return { data, hashInput: bytes };
}

function issue(e: unknown, file?: File): keyof typeof yuqueMessages {
  if (e instanceof RangeError) return "y_large";
  if (file) {
    if (e instanceof Error && e.message === "emptyEntry")
      return "y_officeEmpty";
    if (e instanceof Error && e.message === "missingHead")
      return "y_officeMissingHead";
    return /\.pages$/i.test(file.name) ? "y_pagesBad" : "y_officeBad";
  }
  if (e instanceof HttpError) {
    if (e.status === 403 || e.status === 401) return "y_forbidden";
    if (e.status === 404) return "y_unavailable";
    if (e.status === 413) return "y_large";
    if (e.status === 429) return "y_rate";
    switch (e.meta?.code) {
      case "yuque_not_public":
        return "y_private";
      case "yuque_not_found":
        return "y_notfound";
      case "yuque_invalid_url":
        return "y_invalid";
      case "yuque_format":
        return "y_format";
    }
  }
  return e instanceof Error && e.message === "format" ? "y_format" : "y_failed";
}
export function useYuque(props: GenerationProps) {
  const filePicker = useRef<HTMLInputElement>(null);
  const resumingFile = useRef(false);
  const [fileError, setFileError] = useState<keyof typeof yuqueMessages>();
  function pickFile(resuming = false) {
    resumingFile.current = resuming;
    filePicker.current?.click();
  }
  function openFile(file: File, resuming = false) {
    if (disabled || !importer || state?.reading) return;
    if (
      !/\.(docx|pages)$/i.test(file.name) ||
      file.size > maxBytes ||
      !file.size
    ) {
      setFileError("y_officeLimit");
      return;
    }
    void read({ url: "", file, question: "", anchor: "" }, true, resuming);
  }
  const [state, setState] = useState<State>();
  const [saving, setSaving] = useState(false);
  const [expanded, show] = useState(false);
  const [choices, decide] = useState<Decisions>({});

  const taken = useRef(false);
  const [intent, setIntent] = useState<"all" | "pending" | "side">("all");
  const [view, setView] = useState(initialView);
  const activePanel = view.panel;
  const [edits, setEdits] = useState<Edits>({});
  const [history, setHistory] = useState<UndoStep[]>([]);
  const [notice, setNotice] = useState<keyof typeof yuqueMessages>();
  const [storageError, setStorageError] = useState(false);
  const progressKey = props.importer?.undo
    ? "tsz:yuque:1:" +
      JSON.stringify([
        props.importer.actor,
        props.entryId,
        props.target,
        props.medium,
        props.draft.headword,
        props.sections
      ])
    : "";
  const [resume, setResume] = useState(() =>
    progressKey ? getProgress(progressKey) : undefined
  );
  function setPanel(panel?: Panel) {
    setView((prev) => ({
      ...prev,
      panel,
      sense: undefined,
      filter: "all",
      restrict: undefined,
      source: undefined
    }));
  }
  const [excluded, exclude] = useState<Panel[]>([]);
  const [mapped, setMapped] = useState<ImportPlan["bindings"]>(new Map());
  const [partial, setPartial] =
    useState<Pick<ImportPlan, "draft" | "bindings">>();
  const active = useRef<AbortController | null>(null);
  const {
    importer,
    catalog,
    sections,
    draft,
    medium,
    target,
    disabled,
    loadEquivalentCatalog
  } = props;
  const loaded = state?.loaded;
  const snapshot = JSON.stringify([
    props.entryId,
    props.revision,
    draft,
    props.contextVersion,
    sections,
    catalog?.catalog_version,
    medium,
    target,
    importer?.actor,
    importer?.scores,
    importer?.details,
    importer?.metadata,
    importer?.subtitles,
    importer?.formQuestions
  ]);
  const current = useRef(snapshot);
  useLayoutEffect(() => {
    current.current = snapshot;
  });
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    []
  );
  function reset(discard = true) {
    if (discard && progressKey) {
      try {
        sessionStorage.removeItem(progressKey);
      } catch {
        setStorageError(true);
      }
      setResume(undefined);
    }
    ai.restore();
    setFileError(undefined);
    setNotice(undefined);
    setHistory([]);
    setEdits({});
    setView(initialView);
    active.current?.abort();
    active.current = null;
    setState(undefined);

    exclude([]);
    setMapped(new Map());
    setPartial(undefined);
    show(false);
    decide({});
    taken.current = false;
  }
  function openYoudao(raw: string) {
    if (
      state ||
      disabled ||
      !importer ||
      !props.chat ||
      props.available === false
    )
      return;
    try {
      const youdao = prepare(JSON.parse(raw), draft.headword);
      void read({ youdao, url: youdao.url, question: "", anchor: "" });
    } catch (e) {
      setFileError(
        e instanceof RangeError ? "y_youdaoLimit" : "y_youdaoMismatch"
      );
    }
  }
  async function loadDocument(link: YuqueLink, signal: AbortSignal) {
    if (link.youdao) {
      if (!props.chat || props.available === false)
        throw new Error("unavailable");
      const doc = await convert(
        link.youdao,
        draft.headword,
        props.chat,
        signal
      );
      return { doc, hashInput: new TextEncoder().encode(JSON.stringify(doc)) };
    }
    const [{ data, hashInput }, parser] = await Promise.all([
      readSource(link, signal),
      import("./parseDocument")
    ]);
    signal.throwIfAborted();
    return { doc: parser.parseDocument(data), hashInput };
  }
  async function read(link: YuqueLink, preview = true, resuming = false) {
    if (disabled || !importer) return;
    const prior =
      resume ?? (progressKey ? getProgress(progressKey) : undefined);
    reset(false);
    const controller = new AbortController();
    active.current = controller;
    setState({ link, reading: true });
    try {
      const [{ doc, hashInput }, tags] = await Promise.all([
        loadDocument(link, controller.signal),
        importer.scores && loadEquivalentCatalog
          ? loadEquivalentCatalog().catch(() => undefined)
          : undefined
      ]);
      if (controller.signal.aborted) return;

      if (link.file) {
        if (!doc.senses.length && !doc.forms.length)
          throw new Error("emptyEntry");
        if (!doc.headword) throw new Error("missingHead");
        doc.title = link.file.name;
      }
      const hash = await crypto.subtle.digest("SHA-256", hashInput);
      if (controller.signal.aborted) return;
      const digest = Array.from(new Uint8Array(hash), (v) =>
        v.toString(16).padStart(2, "0")
      ).join("");
      if (resuming && prior?.digest !== digest) {
        setState(undefined);
        setFileError("y_officeWrong");
        return;
      }
      const next = {
        doc,
        digest,
        link,
        tags,
        tagError: !!(importer.scores && loadEquivalentCatalog && !tags),
        snapshot
      };
      if (
        sections.includes("examples") &&
        doc.senses.some((s) => s.examples.some((item) => !item.level))
      )
        setPanel("examples");
      if (prior && prior.url === link.url && !!link.file === !!prior.fileName) {
        if (prior.digest === digest) {
          setView(prior.view);
          setEdits(prior.edits);
          ai.restore(prior.suggestions);
          exclude(prior.excluded);
          if (
            prior.revision === props.revision &&
            prior.snapshot === snapshot
          ) {
            decide(prior.choices);
            setMapped(new Map(prior.bindings));
            setHistory(prior.history);
          } else {
            decide(
              Object.fromEntries(
                Object.entries(prior.choices).filter(
                  ([key]) =>
                    key.startsWith("example:") || key.startsWith("omit:")
                )
              )
            );
            setNotice("y_rebased");
          }
        } else setNotice("y_changedSource");
      }
      if (intent === "pending")
        setView((prev) => ({ ...prev, filter: "pending" }));
      if (intent === "side")
        setView((prev) => ({
          ...prev,
          panel: "groups",
          sense: undefined,
          filter: "all",
          source: "group:0"
        }));
      setIntent("all");
      setState({ link, reading: false, loaded: next });
      show(preview);
      return next;
    } catch (e) {
      if (controller.signal.aborted) return;
      const error = link.youdao ? "y_youdaoFailed" : issue(e, link.file);
      if (resuming) {
        setState(undefined);
        setFileError(error);
      } else setState({ link, reading: false, error });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  const stale = !!loaded && loaded.snapshot !== snapshot;
  const previous = useRef({ draft, snapshot, revision: props.revision });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { draft, snapshot, revision: props.revision };
    if (
      !loaded ||
      before.revision === props.revision ||
      before.snapshot !== loaded.snapshot
    )
      return;
    const saved = importer?.savedImport;
    if (saved?.revision !== props.revision || saved.source !== before.draft)
      return;
    setState({
      link: loaded.link,
      reading: false,
      loaded: { ...loaded, snapshot }
    });
    setNotice("y_saved");
  }, [loaded, snapshot, draft, props.revision, importer?.savedImport]);
  function reopen() {
    if (!resume) return;
    if (resume.fileName) {
      pickFile(true);
      return;
    }
    const found = detectYuque(resume.url);
    if (found && !("error" in found))
      void read({ ...found, anchor: resume.anchor });
  }
  // Only rebase onto the exact draft returned by this application.
  useLayoutEffect(() => {
    if (!partial || !loaded || draft !== partial.draft) return;
    taken.current = false;
    setMapped(partial.bindings);
    setPartial(undefined);
    setState({
      link: loaded.link,
      reading: false,
      loaded: { ...loaded, snapshot }
    });
  }, [partial, loaded, draft, snapshot]);
  const plans = useMemo(() => {
    if (!loaded || stale || !importer || !catalog) return;
    const destination = {
      ...importer,
      draft,
      catalog,
      sections,
      target,
      medium,
      tags: loaded.tags
    };
    const { link } = loaded;
    const doc = reviewDocument(loaded.doc, edits);
    const full = buildImport(doc, link.url, destination, choices, mapped);
    const available = panels.filter(
      (p) => sections.includes(p) && full.rows.some((r) => panelOf(r) === p)
    );
    const panel =
      activePanel && available.includes(activePanel)
        ? activePanel
        : (available.find((p) =>
            full.rows.some((r) => panelOf(r) === p && r.status === "review")
          ) ?? available[0]);
    const selected = available.filter((p) => !excluded.includes(p));
    const scoped = (keys: Panel[], sense?: string) =>
      selectImport(
        full,
        keys,
        doc,
        link.url,
        destination,
        choices,
        mapped,
        sense
      );
    const bulk = selected.length === available.length ? full : scoped(selected);
    const adding = additions(bulk);
    const dependencies = adding.filter((row) => {
      const key = panelOf(row);
      return key !== "warning" && !selected.includes(key);
    });
    const unresolved = full.rows.filter((row) => {
      const key = panelOf(row);
      return (
        key !== "warning" &&
        selected.includes(key) &&
        (row.status === "review" || row.status === "conflict")
      );
    });
    return {
      doc,
      additions: adding.length,
      dependencies: dependencies.length,
      unresolved: unresolved.length,
      full,
      available,
      panel,
      selected,
      bulk,
      single: view.sense
        ? scoped(selected, view.sense)
        : panel && selected.includes(panel)
          ? scoped([panel])
          : undefined
    };
  }, [
    loaded,
    stale,
    importer,
    catalog,
    draft,
    sections,
    target,
    medium,
    choices,
    activePanel,
    view.sense,
    edits,
    excluded,
    mapped
  ]);
  // A blocked preview must not displace the last usable review checkpoint.
  const canResume =
    !loaded?.link.youdao &&
    !!plans &&
    (!plans.full.blocked || plans.full.blocked === "limit");
  const ai = useAiReview(
    plans,
    props.chat,
    choices,
    decide,
    !!props.chat &&
      props.available !== false &&
      expanded &&
      !!plans &&
      !disabled &&
      !stale,
    loaded?.digest
  );
  useLayoutEffect(() => {
    if (!progressKey || !loaded || !canResume || stale || partial) return;
    const progress: Progress = {
      url: loaded.link.url,
      fileName: loaded.link.file?.name,
      anchor: loaded.link.anchor,
      digest: loaded.digest,
      suggestions: ai.answers,
      view,
      choices,
      edits,
      excluded,
      bindings: [...mapped],
      revision: props.revision,
      history,
      snapshot
    };
    setResume(progress);
    try {
      sessionStorage.setItem(progressKey, JSON.stringify(progress));
      setStorageError(false);
    } catch {
      try {
        sessionStorage.setItem(
          progressKey,
          JSON.stringify({ ...progress, history: [] })
        );
      } catch {
        /* keep in memory */
      }
      setStorageError(true);
    }
  }, [
    progressKey,
    canResume,
    ai.answers,
    loaded,
    stale,
    partial,
    view,
    choices,
    edits,
    excluded,
    mapped,
    history,
    props.revision,
    snapshot
  ]);
  function apply(single = false) {
    const plan = single ? plans?.single : plans?.bulk;
    if (
      (!single && !plans?.selected.length) ||
      !plan ||
      !plan.changed ||
      plan.blocked ||
      !importer ||
      taken.current ||
      disabled ||
      !loaded ||
      current.current !== loaded.snapshot
    )
      return;
    taken.current = true;
    ai.clearBatch();
    importer.apply(plan);
    if (importer.undo) {
      const step: UndoStep = {
        draft,
        bindings: [...mapped],
        count: additions(plan).length,
        panels: [...new Set(additions(plan).map((row) => panelOf(row)))],
        time: Date.now(),
        sentenceIds: plan.sentences.map((s) => s.id)
      };
      setHistory((prev) => [...prev.slice(-9), step]);
    }
    setNotice("y_applied");
    setPartial(plan);
  }
  function undo() {
    const step = history.at(-1);
    if (
      !step ||
      !loaded ||
      !importer?.undo ||
      taken.current ||
      disabled ||
      current.current !== loaded.snapshot
    )
      return;
    const valid = validateRuntimeSchema("NextEntry", {
      id: props.entryId,
      target_language: "en",
      kind: importer.kind,
      owner_id: importer.actor,
      revision: props.revision,
      updated_at: new Date().toISOString(),
      draft: step.draft
    }).valid;
    if (!valid || step.draft.headword !== draft.headword) {
      setNotice("y_invalidUndo");
      return;
    }
    taken.current = true;
    const restored = undoDraft(step.draft, importer.persisted ?? step.draft);
    ai.clearBatch();
    importer.undo(restored, step.sentenceIds);
    setPartial({ draft: restored, bindings: new Map(step.bindings) });
    setHistory((prev) => prev.slice(0, -1));
    setNotice("y_undone");
  }
  function compare() {
    if (!loaded) return;
    setHistory([]);
    setNotice("y_rebased");
    setMapped(new Map());
    setPartial(undefined);
    decide({});
    taken.current = false;

    setState({
      link: loaded.link,
      reading: false,
      loaded: { ...loaded, snapshot }
    });
  }
  return {
    ai,
    canResume,
    saving,
    setSaving,
    openYoudao,
    filePicker,
    pickFile,
    openFile,
    resumingFile,
    fileError,
    view,
    setView,
    edits,
    setEdits,
    notice,
    storageError,
    history,
    undo,
    resume,
    reopen,
    intent,
    setIntent,
    state,
    loaded,
    expanded,
    show,
    reset,
    read,
    choices,
    decide,
    plan: plans?.full,
    plans,
    setPanel,
    excluded,
    exclude,
    apply,
    stale,
    compare,
    enabled: !!importer
  };
}
export type YuqueController = ReturnType<typeof useYuque>;
