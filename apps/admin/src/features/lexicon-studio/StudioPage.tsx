import { clipStudioText } from "./text";
import {
  EstimateDialog,
  ReceiptDialog,
  type EstimateTarget,
  type ReceiptTarget
} from "./UsageDialogs";
import { defaultSelection, requestInput } from "./usage";
import type { NextStudioEstimate } from "@tsz/types";
import { ContextButton } from "./ContextButton";
import { ModelControls } from "./ModelControls";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import {
  BackupDialog,
  ConflictDialog,
  downloadDocument
} from "./DocumentDialogs";
import { BranchDialog } from "./BranchDialog";
import { RuleComparison } from "./RuleComparison";
import {
  currentTemplate,
  outstandingTurns,
  versionOf,
  saveVersion,
  type SearchHit
} from "./workspace";
import { StudioNavigation, type StudioTab } from "./StudioNavigation";
import { TrialResults } from "./TrialResults";
import {
  useDesk,
  ruleDraft,
  sameDraft,
  hasInput,
  type Draft,
  type DraftPatch,
  type Trial
} from "./useDesk";
import { checkpoints, trialContext, trialList } from "./trials";
import { Memory } from "./Memory";
import { memoryOverflow, fixedRequirements, templateLabel } from "./model";
import { StudioPane, useStudioLayout } from "./Panels";
import { TemplateEditor } from "./TemplateEditor";
import { useGallery } from "./useGallery";
import { useEffect, useState, useRef, type ComponentRef } from "react";
import { useBlocker, useBeforeUnload } from "react-router-dom";
import {
  ArrowUp,
  Square,
  SquarePen,
  BookOpen,
  PanelLeft,
  PanelRight,
  Laptop,
  CloudCheck,
  LoaderCircle,
  Paperclip,
  BookOpenText
} from "lucide-react";
import {
  Button,
  Card,
  PageHeader,
  Space,
  Alert,
  Skeleton
} from "@tsz/ui/admin/display";
import { Input, Checkbox, Segmented } from "@tsz/ui/admin/forms";
import { Modal, Popconfirm } from "@tsz/ui/admin/overlays";
import { lexiconStudio, useAuthStore } from "@/lib/auth";
import { useStudioT } from "./messages";
import { useStudio } from "./useStudio";
import { useConversation } from "./useConversation";
import {
  accepts,
  words,
  freshThread,
  type Template,
  type Thread,
  type Turn
} from "./model";
import { References } from "./References";
import { Transcript } from "./Transcript";
import "./studio.css";

export function StudioPage() {
  const account = useAuthStore((s) => s.profile?.id);
  return account ? (
    <Workspace key={account} account={account} />
  ) : (
    <Skeleton active />
  );
}
function Workspace({ account }: { account: string }) {
  const t = useStudioT();
  const desk = useDesk(account);
  const {
    data: cloud,
    change,
    error,
    dirty,
    retry,
    readRemote,
    saved,
    resolve,
    downgrade,
    index,
    more,
    loadingMore,
    pending,
    openThread,
    cancelOpen,
    readError
  } = useStudio(lexiconStudio, account, desk.ready ? desk.initial : null);
  const [complete, setComplete] = useState<typeof saved>();
  const [exportBusy, setExportBusy] = useState(false);
  const [estimate, setEstimate] = useState<{
    source: Thread | string;
    draft?: Draft;
    targets: EstimateTarget[];
  }>();
  const [measured, setMeasured] = useState<{
    source: Thread | string;
    draft?: Draft;
    result: NextStudioEstimate;
  }>();
  const [receipts, setReceipts] = useState<ReceiptTarget[]>();
  const [dialog, setDialog] = useState<"backup" | "conflict">();
  const [fork, setFork] = useState<{ source: Thread; through: number }>();
  const [jump, setJump] = useState<{ index: number; id: string }>();
  const [pinText, setPinText] = useState<{ index: number; text: string }>();
  const data = desk.ready ? cloud : undefined;
  const [empty, setEmpty] = useState(freshThread);
  const [blank] = useState(freshThread);
  const [deletions, setDeleting] = useState<{ id: string; local: boolean }[]>(
    []
  );
  const deleting = deletions.map((row) => row.id);
  const [copies, setCopies] = useState<{ source: Thread; copy: Thread }[]>([]);
  const { drafts, active } = desk;
  const remoteIds = new Set(data?.threads.map((thread) => thread.id));
  const summaries = new Map(index?.items.map((row) => [row.id, row]));
  // Once saved, a thread must go through the same detail lookup as every
  // other summary, even if it began as this page's blank composer.
  const unsavedBlank = !summaries.has(empty.id);
  const unresolved = new Set<string>();
  const localThreads = Object.entries(drafts).flatMap(([id, d]) => {
    if (!hasInput(d) || deleting.includes(id) || remoteIds.has(id)) return [];
    const row = summaries.get(id);
    if (
      index &&
      (id !== empty.id || !unsavedBlank) &&
      (row || (index.total && !index.local.has(id)))
    )
      unresolved.add(id);
    return [
      {
        ...blank,
        id,
        title: row?.title ?? "",
        archived: row?.archived,
        pinned: row?.pinned
      }
    ];
  });
  const current =
    data?.threads.find((c) => c.id === active) ??
    (active === empty.id && unsavedBlank ? empty : undefined) ??
    localThreads.find((c) => c.id === active && !unresolved.has(c.id)) ??
    (active &&
    drafts[active] &&
    !deleting.includes(active) &&
    (!index || index.local.has(active) || !index.total)
      ? { ...blank, id: active }
      : undefined) ??
    data?.threads.find((row) => !row.archived) ??
    localThreads.find((c) => !unresolved.has(c.id)) ??
    (unsavedBlank ? empty : blank);
  const { id } = current;
  // Local-only thread summaries are rebuilt on each render. Their draft holds
  // the inputs until the first cloud write creates a stable thread object.
  const contextSource = remoteIds.has(id) ? current : id;
  const draft = drafts[id] ?? {};
  // Continuations replace a turn in place, so the newest request may not be
  // the last row. A new append or a replaced row invalidates this local hint.
  const resumed = draft.lastResume;
  const latestIndex =
    resumed &&
    resumed.count === current.turns.length &&
    current.turns[resumed.index]?.runId === resumed.runId
      ? resumed.index
      : current.turns.length - 1;
  const latestContext = current.turns[latestIndex]?.context;
  const selection = draft.selection ?? defaultSelection;
  const mode = draft.mode ?? "chat";
  const question =
    mode === "preview" ? (draft.terms ?? "") : (draft[mode] ?? "");
  const preview = mode === "preview";
  const sendsImages = (intent: Turn["mode"]) =>
    intent === "preview" ? !!draft.trialImages : !draft.lean;
  const patch = (v: DraftPatch) => desk.write(id, v);
  const [query, setQuery] = useState("");
  const [nav, setNav] = useState<StudioTab>("history");
  const { side, setSide, panel, setPanel, narrow } = useStudioLayout();
  const attachment = useRef<HTMLInputElement>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [replacement, setReplacement] = useState<string>();
  const [renaming, setRenaming] = useState<{ thread: Thread; title: string }>();
  const input = useRef<ComponentRef<typeof Input.TextArea>>(null);
  const [warning, setWarning] = useState("");
  const [confirmTrial, setConfirmTrial] = useState<{
    targets: string[];
    rows: Trial[];
  }>();
  const gallery = useGallery(current, setWarning, draft, (ids) => {
    const added = ids.length > (draft.imageIds?.length ?? 0);
    void patch({
      imageIds: ids,
      ...(added && !current.turns.length && !question.trim() && !preview
        ? { mode: "template" }
        : {}),
      ...(added ? { trialImages: false } : {}),
      ...(!ids.length ? { pinned: false, trialImages: false } : {})
    });
  });
  const pro = selection.model === "deepseek-v4-pro";
  const incompatible = pro && sendsImages(mode) && gallery.images.length > 0;
  const {
    live: stream,
    firstToken,
    send,
    stop,
    resume,
    blocked,
    clearBlocked,
    running
  } = useConversation(lexiconStudio.chat, (destination, turn, replaceIndex) => {
    if (replaceIndex !== undefined && turn.runId) {
      void desk.write(destination, {
        lastResume: {
          index: replaceIndex,
          runId: turn.runId,
          count: current.turns.length
        }
      });
    }
    change((d) => ({
      ...d,
      threads: d.threads.map((c) =>
        c.id === destination
          ? {
              ...c,
              turns:
                replaceIndex === undefined
                  ? [...c.turns, turn]
                  : c.turns.map((old, index) =>
                      index === replaceIndex ? turn : old
                    )
            }
          : c
      )
    }));
  });
  const live = stream?.threadId === id ? stream : undefined;
  const busy = !!running;
  const here = running === id;
  const localError = desk.failed || gallery.failed;
  const writing = desk.writing || gallery.writing;
  const leave =
    dirty ||
    busy ||
    writing ||
    (localError && Object.values(drafts).some(hasInput));
  const blocker = useBlocker(leave);
  useBeforeUnload((e) => {
    if (leave) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  // Defer destructive cleanup until a server acknowledgement. Reloading a
  // conflict may restore this thread, including its original images.
  useEffect(() => {
    if (!data || dirty || error || busy) return;
    if (copies.length) {
      for (const { source, copy } of copies) {
        if (!data.threads.some((row) => row.id === copy.id)) continue;
        const d = drafts[source.id];
        if (d?.ruleDraft && sameDraft(d.ruleDraft, source))
          void desk.write(source.id, { ruleDraft: undefined });
        if (d?.unsynced?.length)
          void desk.write(source.id, {
            unsynced: outstandingTurns(d.unsynced, source)
          });
      }
      setCopies([]);
    }
    if (deletions.length) {
      for (const { id: key, local } of deletions) {
        if (
          index
            ? index.deleted.has(key) || local
            : !data.threads.some((c) => c.id === key)
        ) {
          gallery.discard(key);
          void desk.write(key, null);
        }
      }
      setDeleting([]);
    }
    for (const [key, d] of Object.entries(drafts)) {
      if (!d.ruleDraft && !d.unsynced?.length) continue;
      const thread = data.threads.find((c) => c.id === key);
      if (!thread) continue;
      if (d.ruleDraft && sameDraft(d.ruleDraft, thread))
        void desk.write(key, { ruleDraft: undefined });
      if (!d.unsynced?.length) continue;
      const pending = outstandingTurns(d.unsynced, thread);
      if (pending.length !== d.unsynced.length)
        void desk.write(key, { unsynced: pending });
    }
  }, [
    data,
    dirty,
    error,
    busy,
    deletions,
    copies,
    drafts,
    desk,
    gallery,
    index
  ]);

  function update(patch: Partial<Thread>) {
    if (
      "rules" in patch ||
      "name" in patch ||
      "section" in patch ||
      "graded" in patch
    )
      void desk.write(id, { ruleDraft: ruleDraft({ ...current, ...patch }) });
    if (patch.rules !== undefined && patch.rules !== current.rules)
      patch = { ...patch, draftId: newWordNodeId() };
    change((d) => ({
      ...d,
      threads: [
        { ...(d.threads.find((c) => c.id === id) ?? current), ...patch },
        ...d.threads.filter((c) => c.id !== id)
      ]
    }));
    desk.select(id);
  }
  function select(next: string) {
    cancelOpen();
    setEstimate(undefined);
    clearBlocked();
    desk.select(next);
    setJump(undefined);
    setWarning("");
    setReplacement(undefined);
    setConfirmTrial(undefined);
    setConfirmSend(false);
    if (narrow) setSide(false);
  }
  function create(template?: Template) {
    const c = freshThread();
    if (template) {
      c.origin = versionOf(template, data?.templates ?? []);
      c.draftId = newWordNodeId();
      c.rules = template.text;
      c.name = template.name;
      c.section = template.section;
      c.title = templateLabel(template.name, template.version);
      change((d) => ({ ...d, threads: [c, ...d.threads] }));
      void desk.write(c.id, { mode: "preview", ruleDraft: ruleDraft(c) });
    }
    if (!template) setEmpty(c);
    select(c.id);
    setNav("history");
    setQuery("");
    setPanel(!!template && !narrow);
    if (!narrow) requestAnimationFrame(() => input.current?.focus());
  }
  function setMode(next: Turn["mode"]) {
    clearBlocked();
    setWarning("");
    void patch({
      mode: next,
      ...(next !== "chat" ? { focus: undefined } : {})
    });
  }
  function adoptRules(text: string) {
    update({ rules: text });
    setMode("preview");
    setPanel(!narrow);
    setReplacement(undefined);
    input.current?.focus();
  }
  function run(
    questions: string[],
    intent: Turn["mode"],
    options: {
      targets?: string[];
      rows?: Trial[];
      clear?: "chat" | "template";
    } = {}
  ) {
    if (!questions[0] || busy || !data) return false;
    const draftId = current.draftId ?? newWordNodeId();
    const context = trialContext({ ...current, draftId }, draft, intent);
    const images = sendsImages(intent) ? gallery.images : [];
    if (gallery.missing && sendsImages(intent)) {
      setWarning(t("missingImage"));
      return false;
    }
    if (pro && images.length) {
      if (!incompatible) setWarning(t("flashRequired"));
      return false;
    }
    if (memoryOverflow(fixedRequirements(context))) {
      setWarning(t("contextLimit"));
      return false;
    }
    setJump(undefined);
    update({
      draftId,
      title:
        current.title ||
        clipStudioText(
          options.targets
            ? t("trialTitle", { word: options.targets[0] })
            : questions[0] === t("draft")
              ? t("materialTitle")
              : questions[0],
          48
        )
    });
    setWarning("");
    void send(context, questions, intent, {
      images,
      selection,
      separatePinned: true,
      versionRef: currentVersion
        ? versionOf(currentVersion, data.templates)
        : undefined,
      checkpoints: checkpoints(patch, {
        ...options,
        usedImages: !!images.length
      })
    });
    return true;
  }
  function startTrial(
    targets: string[],
    rows: Trial[] = draft.trials ?? [],
    confirmed = false
  ) {
    if (
      !targets.length ||
      busy ||
      (!current.rules.trim() && targets.length > 1)
    )
      return;
    if (
      !confirmed &&
      rows.some((r) => r.status === "unknown" && targets.includes(r.word))
    ) {
      setConfirmTrial({ targets, rows });
      return;
    }
    run(
      targets.map((word) => t("previewWord", { word })),
      "preview",
      { targets, rows }
    );
  }
  let terms: string[] = [];
  if (preview && question.trim()) {
    try {
      terms = words(question);
    } catch {
      terms = [];
    }
  }
  const trialRows = draft.trials ?? [];
  const showTrials = preview && !!trialRows.length;
  const exactList =
    terms.length === trialRows.length &&
    terms.every((w, i) => trialRows[i]?.word === w);
  const selected = trialRows.filter((r) => r.selected).map((r) => r.word);
  const waiting = trialRows
    .filter((r) => r.status === "waiting")
    .map((r) => r.word);
  const subset = exactList ? (selected.length ? selected : waiting) : [];
  const count = subset.length || terms.length;
  const actionLabel = subset.length
    ? selected.length
      ? "rerun"
      : "resumeWaiting"
    : exactList
      ? "runAgain"
      : "trialAction";
  const invalidTrial = !count || (!current.rules.trim() && count > 1);
  const promptText =
    question.trim() ||
    (mode === "template"
      ? t("draft")
      : sendsImages(mode) && gallery.images.length
        ? t("imageQuestion")
        : "");
  function inspectRequest() {
    const selected = !canSubmit
      ? [""]
      : preview
        ? subset.length
          ? subset
          : terms
        : [promptText];
    const context = trialContext(current, draft, mode);
    try {
      setEstimate({
        source: contextSource,
        draft: drafts[id],
        targets: selected.map((label) => ({
          label,
          body: requestInput(
            context,
            preview && label ? t("previewWord", { word: label }) : label,
            mode,
            sendsImages(mode) ? gallery.images : [],
            undefined,
            true,
            selection
          )
        }))
      });
    } catch {
      setWarning(t("contextLimit"));
    }
  }
  function inspectReceipts(rows: { id: string; label: string }[]) {
    setReceipts(rows.map((row) => ({ ...row, first: firstToken(row.id) })));
  }
  function submit(confirmed = false) {
    if (preview) {
      if (!invalidTrial) {
        if (subset.length) startTrial(subset);
        else startTrial(terms, trialList(terms, trialRows));
      }
      return;
    }
    const q = promptText;
    if (!q || q.length > 4000) return;
    if (!confirmed && draft.pending) {
      setConfirmSend(true);
      return;
    }
    run([q], mode, { clear: mode });
  }
  function setReferences(references: Thread["references"]) {
    if (references.length > current.references.length) {
      if (preview) void patch({ trialReferences: false });
      else if (!current.turns.length && !question.trim()) setMode("template");
    }
    update({ references });
  }
  function edit(text: string) {
    if (draft.chat?.trim()) text = draft.chat + "\n" + text;
    if (text.length > 4000) {
      setWarning(t("over"));
      return;
    }
    void patch({ chat: text, mode: "chat" });
    input.current?.focus();
  }
  const currentVersion = currentTemplate(current, data?.templates ?? []);
  const pinned = fixedRequirements(current);
  async function openRemote(key: string, at?: number) {
    if (
      deleting.includes(key) ||
      !(await openThread(
        key,
        [id, ...(running ? [running] : [])],
        !!drafts[key]
      ))
    )
      return;
    select(key);
    if (at !== undefined) {
      void desk.write(key, { mode: "chat", focus: undefined });
      setJump({ id: key, index: at });
    }
    setQuery("");
    setNav("history");
  }
  async function openBackup() {
    if (!index) {
      setComplete(undefined);
      setDialog("backup");
      return;
    }
    setExportBusy(true);
    try {
      const full = await readRemote();
      setComplete(full);
      setDialog("backup");
    } catch {
      setWarning(t("loadFailed"));
    } finally {
      setExportBusy(false);
    }
  }
  async function locate(hit: SearchHit) {
    const key = hit.thread.id;
    if (
      deleting.includes(key) ||
      (unresolved.has(key) &&
        !(await openThread(key, [id, ...(running ? [running] : [])], true)))
    )
      return;
    select(key);
    setQuery("");
    setNav("history");
    if (hit.kind === "rules") setPanel(true);
    if (hit.index !== undefined) {
      void desk.write(key, { mode: "chat", focus: undefined });
      setJump({ id: key, index: hit.index });
    }
    if (hit.kind === "reason") void desk.write(key, { mode: "preview" });
    if (hit.kind === "activeDraft") {
      const d = drafts[key];
      const term = query.trim().toLowerCase();
      const next = d?.chat?.toLowerCase().includes(term)
        ? "chat"
        : d?.template?.toLowerCase().includes(term)
          ? "template"
          : "preview";
      void desk.write(key, { mode: next });
      requestAnimationFrame(() => input.current?.focus());
    }
  }
  const initial = !current.turns.length && !live && !showTrials;
  const canSubmit = preview
    ? !invalidTrial
    : !!(
        question.trim() ||
        (sendsImages(mode) && gallery.images.length) ||
        (mode === "template" &&
          ((!draft.lean &&
            (current.turns.length || current.references.length)) ||
            pinned.length > 0 ||
            current.rules.trim()))
      );
  const localStatus = writing ? t("localSaving") : t("localSaved");
  const focus = draft.trials?.find((r) => r.word === draft.focus);
  const showLocal = hasInput(draft);
  const syncStatus = dirty ? t("cloudSaving") : t("cloudSaved");
  const initialHeading = preview
    ? "emptyTrial"
    : mode === "template"
      ? "materialTitle"
      : "intro";
  return (
    <div className="lexicon-studio">
      <div className="studio-top">
        <Button
          type="text"
          icon={<PanelLeft />}
          title={t("workspace")}
          aria-label={t("toggles")}
          aria-pressed={side}
          onClick={() => setSide(!side)}
        />
        <PageHeader
          title={t("title")}
          className="studio-header"
          actions={
            <>
              {data && (
                <Memory
                  key={current.id}
                  thread={current}
                  latest={latestContext}
                  pinnedOnly={preview || !!draft.lean || !!draft.focus}
                  busy={here}
                  update={(patch) => {
                    update(patch);
                    clearBlocked();
                    setWarning("");
                  }}
                />
              )}
              {data && !error && remoteIds.has(id) && (
                <span
                  className="studio-sync"
                  role="status"
                  aria-label={syncStatus}
                  title={syncStatus}
                >
                  {dirty ? <LoaderCircle /> : <CloudCheck />}
                  <span>{syncStatus}</span>
                </span>
              )}
              <Button
                type="text"
                aria-label={t("panel")}
                title={t("panel")}
                icon={<PanelRight />}
                aria-pressed={panel}
                onClick={() => setPanel(!panel)}
              >
                <span>{t("panel")}</span>
              </Button>
              <Button
                type="text"
                className="studio-new-chat"
                aria-label={t("newChat")}
                title={t("newChat")}
                disabled={!data}
                icon={<SquarePen />}
                onClick={() => create()}
              >
                <span>{t("newChat")}</span>
              </Button>
            </>
          }
        />
      </div>
      {saved?.original !== undefined && (
        <Alert
          type="warning"
          title={t("repairedLabels")}
          action={
            <Button
              onClick={() =>
                downloadDocument(
                  saved.original!,
                  "lexicon-studio-original-" + saved.revision
                )
              }
            >
              {t("downloadOriginal")}
            </Button>
          }
        />
      )}
      {data &&
        saved?.revision !== 0 &&
        saved?.data.format === 1 &&
        !dirty &&
        !error && <Alert type="info" closable title={t("oldFormat")} />}
      {error && (
        <Alert
          type="error"
          title={t(error)}
          action={
            <Space wrap>
              {data && (
                <Button
                  onClick={() =>
                    downloadDocument(JSON.stringify(data), "lexicon-studio")
                  }
                >
                  {t(index ? "exportPartial" : "download")}
                </Button>
              )}
              {error === "conflict" && (
                <Button disabled={busy} onClick={() => setDialog("conflict")}>
                  {t("compareCloud")}
                </Button>
              )}
              {error === "conflict" ? (
                <Popconfirm
                  title={t("reload")}
                  onConfirm={() => {
                    setDeleting([]);
                    retry();
                  }}
                >
                  <Button disabled={busy}>{t("reload")}</Button>
                </Popconfirm>
              ) : (
                <Button onClick={retry}>{t("retry")}</Button>
              )}
            </Space>
          }
        />
      )}
      {readError && (
        <Alert
          type="error"
          title={t("loadFailed")}
          closable
          onClose={cancelOpen}
          action={
            <Button
              onClick={() =>
                readError === "page" ? void more() : void openRemote(readError)
              }
            >
              {t("retry")}
            </Button>
          }
        />
      )}
      {exportBusy && (
        <span role="status" className="studio-sync">
          {t("loadingBackup")}
        </span>
      )}
      {!data && !error && (
        <Card>
          <Skeleton active />
        </Card>
      )}
      {data && (
        <div className="studio-layout" data-panel={panel} data-side={side}>
          <StudioPane
            kind="nav"
            visible={side}
            overlay={narrow}
            close={() => setSide(false)}
          >
            <StudioNavigation
              remote={
                index
                  ? {
                      index,
                      fetch: lexiconStudio.scale.threads,
                      loadingMore,
                      pending,
                      deleting,
                      more,
                      open: (row, search) =>
                        void openRemote(
                          row.id,
                          search ? (row.match_index ?? undefined) : undefined
                        )
                    }
                  : undefined
              }
              nav={nav}
              setNav={setNav}
              query={query}
              setQuery={setQuery}
              data={data}
              current={current}
              localThreads={localThreads}
              unresolved={unresolved}
              drafts={drafts}
              running={running}
              progress={stream && stream.index + " / " + stream.total}
              select={(key) =>
                unresolved.has(key) ? void openRemote(key) : select(key)
              }
              create={create}
              change={change}
              openEditor={() => setPanel(true)}
              rename={(thread) => setRenaming({ thread, title: thread.title })}
              openBranch={(source, through) => setFork({ source, through })}
              locate={locate}
              backup={() => void openBackup()}
              remove={(key) => {
                if (remoteIds.has(key))
                  change((d) => ({
                    ...d,
                    threads: d.threads.filter((c) => c.id !== key)
                  }));
                setDeleting((old) => [
                  ...old,
                  {
                    id: key,
                    local: !saved?.data.threads.some((row) => row.id === key)
                  }
                ]);
                if (key === id) create();
              }}
              cite={(r) => {
                const next = [...current.references, r];
                if (!accepts(next)) {
                  setWarning(t("limit"));
                  return;
                }
                setReferences(next);
                setWarning("");
                if (narrow) setSide(false);
              }}
            />
          </StudioPane>
          <Card className="studio-main" role="region" aria-label={t("chat")}>
            {(current.parent || current.archived) && (
              <div className="studio-parent">
                {current.archived && (
                  <Button
                    type="link"
                    onClick={() => update({ archived: false })}
                  >
                    {t("unarchive")}
                  </Button>
                )}
                {current.parent &&
                  (remoteIds.has(current.parent.id) || index) && (
                    <Button
                      type="link"
                      onClick={() => void openRemote(current.parent!.id)}
                    >
                      {t("parentChat")} ·{" "}
                      {current.parent.count
                        ? t("matchAt", { count: current.parent.count })
                        : t("rulesOnly")}
                    </Button>
                  )}
              </div>
            )}
            {showTrials ? (
              <TrialResults
                rows={trialRows}
                inspect={lexiconStudio.scale ? inspectReceipts : undefined}
                versions={
                  new Map(
                    current.turns
                      .filter((turn) => turn.runId && turn.versionRef)
                      .map((turn) => [turn.runId!, turn.versionRef!])
                  )
                }
                rules={current.rules}
                graded={current.graded}
                busy={busy}
                live={live}
                edit={(word, changes) =>
                  void patch({
                    trials: trialRows.map((r) =>
                      r.word === word ? { ...r, ...changes } : r
                    )
                  })
                }
                ask={(word) => {
                  void patch({
                    mode: "chat",
                    focus: word,
                    focusFrom: current.turns.length,
                    lean: false
                  });
                  input.current?.focus();
                }}
              />
            ) : (
              !initial && (
                <Transcript
                  key={current.id + ":" + (jump?.index ?? "")}
                  turns={current.turns}
                  latestIndex={latestIndex}
                  inspect={
                    lexiconStudio.scale
                      ? (requestId, i) =>
                          inspectReceipts([
                            {
                              id: requestId,
                              label: t("matchAt", { count: i + 1 })
                            }
                          ])
                      : undefined
                  }
                  jump={jump?.id === id ? jump : undefined}
                  branch={(i) => setFork({ source: current, through: i + 1 })}
                  pin={(index, text) => setPinText({ index, text })}
                  busy={busy}
                  resume={(index) => {
                    const turn = current.turns[index]!;
                    const base =
                      turn.mode === "preview" && !turn.sources.length
                        ? { ...current, references: [] }
                        : current;
                    const images = (turn.images ?? []).flatMap(
                      (img) =>
                        gallery.originals.find((p) => p.id === img.id) ?? []
                    );
                    void resume(base, index, images, selection);
                  }}
                  rules={current.rules}
                  gallery={gallery}
                  live={live}
                  edit={edit}
                  send={(q, m) => run([q], m)}
                  adopt={(text) => {
                    if (current.rules.trim() && current.rules !== text)
                      setReplacement(text);
                    else adoptRules(text);
                  }}
                  rate={(i, rating) =>
                    update({
                      turns: current.turns.map((turn, index) =>
                        i === index ? { ...turn, rating } : turn
                      )
                    })
                  }
                />
              )
            )}
            <div className="studio-prompt" data-initial={initial}>
              {initial && !gallery.images.length && (
                <h2>{t(initialHeading)}</h2>
              )}
              {draft.ruleDraft && !sameDraft(draft.ruleDraft, current) && (
                <Alert
                  type="warning"
                  title={t("ruleBackup")}
                  description={
                    <details>
                      <summary>{t("previousRules")}</summary>
                      <pre>{draft.ruleDraft.rules}</pre>
                    </details>
                  }
                  action={
                    <Space wrap>
                      <Button
                        disabled={here}
                        onClick={() => {
                          if (draft.ruleDraft) {
                            update(draft.ruleDraft);
                            setPanel(true);
                          }
                        }}
                      >
                        {t("restoreRule")}
                      </Button>
                      <Button
                        disabled={here}
                        onClick={() => void patch({ ruleDraft: undefined })}
                      >
                        {t("keepRemote")}
                      </Button>
                    </Space>
                  }
                />
              )}
              {localError && <Alert type="warning" title={t("localOnly")} />}
              {draft.pending && !here && (
                <Alert
                  type="warning"
                  title={t("interrupted")}
                  description={draft.pending.turn.answer}
                />
              )}
              {draft.unsynced?.length && !dirty && !here ? (
                <details>
                  <summary>{t("localRecovery")}</summary>
                  {draft.unsynced.map((r, n) => (
                    <p key={n}>
                      {r.question} · {r.answer}
                    </p>
                  ))}
                </details>
              ) : null}
              {gallery.missing && !gallery.loading && (
                <Alert
                  type="warning"
                  title={t("missingImage")}
                  action={
                    <Button onClick={() => gallery.select(gallery.images)}>
                      {t("dropMissing")}
                    </Button>
                  }
                />
              )}
              {busy && !here && (
                <Button type="link" onClick={() => select(running)}>
                  {t("activeRun")}
                </Button>
              )}
              {blocked && (
                <Alert
                  type="warning"
                  title={t(blocked)}
                  closable
                  onClose={clearBlocked}
                />
              )}
              {warning && (
                <Alert
                  type="warning"
                  title={warning}
                  closable
                  onClose={() => setWarning("")}
                />
              )}
              <References
                key={current.id}
                disabled={here || gallery.loading}
                fileInput={attachment}
                references={current.references}
                images={gallery.images}
                setImages={gallery.select}
                preview={preview}
                omitPhotos={!sendsImages(mode)}
                pinned={!!draft.pinned}
                library={data.library}
                pin={(ref) =>
                  change((d) => ({ ...d, library: [ref, ...d.library] }))
                }
                change={setReferences}
              >
                {(attach, reading) => (
                  <>
                    {current.rules.trim() && !panel && (
                      <Button
                        className="studio-current"
                        type="text"
                        icon={<BookOpen />}
                        title={t("currentTemplate")}
                        onClick={() => setPanel(true)}
                      >
                        {currentVersion
                          ? templateLabel(
                              currentVersion.name,
                              currentVersion.version
                            )
                          : current.name.trim() || t("ruleLabel")}
                      </Button>
                    )}
                    <div className="studio-modes">
                      <Segmented<Turn["mode"]>
                        value={mode}
                        aria-label={t("intent")}
                        options={[
                          { value: "template", label: t("extractRules") },
                          { value: "preview", label: t("trialMode") },
                          { value: "chat", label: t("askMode") }
                        ]}
                        disabled={here || reading}
                        onChange={setMode}
                      />
                      {showLocal && !localError && (
                        <span role="status">
                          <Laptop />
                          {localStatus}
                        </span>
                      )}
                    </div>
                    {mode === "chat" && focus && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() => void patch({ focus: undefined })}
                      >
                        {t("trialAsk", { word: focus.word })} ·{" "}
                        {t("cancelFocus")}
                      </Button>
                    )}
                    <Input.TextArea
                      ref={input}
                      aria-label={t(
                        preview
                          ? "trialMode"
                          : mode === "template"
                            ? "extractRules"
                            : "chat"
                      )}
                      maxLength={preview ? undefined : 4000}
                      autoSize={{ minRows: 1, maxRows: showTrials ? 2 : 6 }}
                      value={question}
                      disabled={here}
                      placeholder={t(
                        preview
                          ? "terms"
                          : mode === "template"
                            ? "extractHint"
                            : "placeholder"
                      )}
                      onChange={(e) =>
                        void patch({
                          [preview ? "terms" : mode]: e.target.value
                        })
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing &&
                          !preview
                        ) {
                          e.preventDefault();
                          if (
                            !busy &&
                            !reading &&
                            canSubmit &&
                            !incompatible &&
                            (!gallery.missing || !sendsImages(mode))
                          )
                            submit();
                        }
                      }}
                    />
                    {preview && !!question.trim() && (
                      <div className="studio-trial-info" aria-live="polite">
                        {count > 1 && !current.rules.trim()
                          ? t("noTrialRules")
                          : !terms.length
                            ? t("invalidTerms")
                            : t("cost", { count })}
                        {terms.length > 0 &&
                          " · " +
                            (draft.trialImages && gallery.images.length
                              ? t("trialImagesCount", {
                                  count: gallery.images.length,
                                  total: gallery.images.length * count
                                })
                              : t("noImages"))}
                        {showTrials && !exactList && terms.length > 0 && (
                          <div>{t("activeTerms")}</div>
                        )}
                      </div>
                    )}
                    {incompatible && (
                      <div className="studio-trial-info" role="status">
                        {t("flashRequired")}
                      </div>
                    )}
                    <div className="studio-bar">
                      {attach}
                      <ModelControls
                        key={id}
                        value={selection}
                        disabled={here}
                        change={(next) => {
                          clearBlocked();
                          if (warning === t("flashRequired")) setWarning("");
                          void patch({ selection: next });
                        }}
                      />
                      <div className="studio-submit">
                        {lexiconStudio.scale && (
                          <ContextButton
                            estimate={
                              !here &&
                              measured?.source === contextSource &&
                              measured.draft === drafts[id]
                                ? measured.result
                                : undefined
                            }
                            last={here ? live?.context : latestContext}
                            inspect={inspectRequest}
                            disabled={
                              here ||
                              reading ||
                              incompatible ||
                              (gallery.missing && sendsImages(mode))
                            }
                          />
                        )}
                        {here ? (
                          <Button
                            className="studio-send"
                            icon={<Square />}
                            onClick={stop}
                          >
                            {t("stop")}
                          </Button>
                        ) : (
                          <Button
                            className="studio-send"
                            icon={<ArrowUp />}
                            aria-label={mode === "chat" ? t("send") : undefined}
                            title={mode === "chat" ? t("send") : undefined}
                            onClick={() => submit()}
                            disabled={
                              busy ||
                              reading ||
                              !canSubmit ||
                              incompatible ||
                              (gallery.missing && sendsImages(mode))
                            }
                          >
                            {preview
                              ? terms.length
                                ? t(actionLabel, { count })
                                : t("trialMode")
                              : mode === "template"
                                ? t("extractRules")
                                : null}
                          </Button>
                        )}
                      </div>
                    </div>
                    {(gallery.images.length > 0 ||
                      preview ||
                      current.turns.length > 0) && (
                      <div className="studio-scopes">
                        {gallery.images.length > 0 &&
                          (preview || !draft.lean) &&
                          (preview ? (
                            <Checkbox
                              checked={!!draft.trialImages}
                              disabled={here}
                              onChange={(e) =>
                                void patch({ trialImages: e.target.checked })
                              }
                            >
                              {t("includePhotos", {
                                count: gallery.images.length
                              })}
                            </Checkbox>
                          ) : (
                            <Checkbox
                              checked={!!draft.pinned}
                              disabled={here}
                              onChange={(e) =>
                                void patch({ pinned: e.target.checked })
                              }
                            >
                              {t("photoPinned")}
                            </Checkbox>
                          ))}
                        {preview && current.references.length > 0 && (
                          <Checkbox
                            checked={!!draft.trialReferences}
                            disabled={here}
                            onChange={(e) =>
                              void patch({ trialReferences: e.target.checked })
                            }
                          >
                            {t("includeText", {
                              count: current.references.length
                            })}
                          </Checkbox>
                        )}
                        <details>
                          <summary>
                            {t("scope")} ·{" "}
                            {t("pinnedCount", {
                              count: pinned.length
                            })}
                          </summary>
                          {preview ? (
                            <p>{t("isolated")}</p>
                          ) : (
                            <Checkbox
                              checked={!!draft.lean}
                              disabled={here || !!focus}
                              onChange={(e) =>
                                void patch({ lean: e.target.checked })
                              }
                            >
                              {t("lean")}
                            </Checkbox>
                          )}
                          {pinned.map((text, i) => (
                            <p key={i}>{text}</p>
                          ))}
                        </details>
                      </div>
                    )}
                  </>
                )}
              </References>
              {initial &&
                mode === "chat" &&
                !question &&
                !gallery.images.length &&
                !current.references.length &&
                !current.rules && (
                  <div className="studio-guides">
                    <Button
                      icon={<Paperclip />}
                      onClick={() => {
                        void patch({
                          mode: "template",
                          template: draft.template || t("guide1")
                        });
                        attachment.current?.click();
                      }}
                    >
                      {t("example1")}
                    </Button>
                    <Button
                      icon={<BookOpenText />}
                      onClick={() => edit(t("guide2"))}
                    >
                      {t("example2")}
                    </Button>
                  </div>
                )}
            </div>
          </Card>
          <StudioPane
            kind="panel"
            visible={panel}
            overlay={narrow}
            close={() => setPanel(false)}
          >
            <TemplateEditor
              key={current.id}
              current={current}
              templates={data.templates}
              busy={here}
              dirty={dirty || !!error}
              update={update}
              backToChat={() => {
                setPanel(false);
                setMode("chat");
                if (!narrow) input.current?.focus();
              }}
              save={() => {
                change((d) => saveVersion(d, id));
                setQuery("");
                setNav("templates");
                if (window.innerWidth >= 1250) setSide(true);
              }}
              preview={
                preview
                  ? undefined
                  : () => {
                      setMode("preview");
                      if (narrow) setPanel(false);
                      input.current?.focus();
                    }
              }
            />
          </StudioPane>
        </div>
      )}
      {estimate && estimate.source === contextSource && (
        <EstimateDialog
          targets={estimate.targets}
          lastInput={latestContext?.sent_tokens}
          close={(result) => {
            if (result && estimate.targets.length === 1)
              setMeasured({
                source: estimate.source,
                draft: estimate.draft,
                result
              });
            setEstimate(undefined);
          }}
        />
      )}
      {receipts && (
        <ReceiptDialog
          targets={receipts}
          close={() => setReceipts(undefined)}
        />
      )}
      <Modal
        open={confirmSend}
        width={480}
        title={t("confirmRetry")}
        okText={t("send")}
        cancelText={t("cancel")}
        onCancel={() => setConfirmSend(false)}
        onOk={() => {
          setConfirmSend(false);
          submit(true);
        }}
      />
      <Modal
        open={!!confirmTrial}
        width={480}
        title={t("retryUnknown")}
        okText={t("regenerate")}
        cancelText={t("cancel")}
        onCancel={() => setConfirmTrial(undefined)}
        onOk={() => {
          if (confirmTrial)
            startTrial(confirmTrial.targets, confirmTrial.rows, true);
          setConfirmTrial(undefined);
        }}
      />
      {replacement !== undefined && (
        <RuleComparison
          before={current.rules}
          candidate={replacement}
          busy={here}
          close={() => setReplacement(undefined)}
          apply={adoptRules}
        />
      )}
      {fork && (
        <BranchDialog
          account={account}
          source={fork.source}
          through={fork.through}
          close={() => setFork(undefined)}
          create={(copy) => {
            setFork(undefined);
            change((d) => ({ ...d, threads: [copy, ...d.threads] }));
            select(copy.id);
            setQuery("");
            setNav("history");
            setPanel(false);
          }}
        />
      )}
      {dialog === "conflict" && data && saved && (
        <ConflictDialog
          base={saved.data}
          local={data}
          read={readRemote}
          account={account}
          close={() => setDialog(undefined)}
          commit={(remote, combined, pairs) => {
            setDialog(undefined);
            setDeleting([]);
            setCopies(pairs);
            resolve(remote, combined);
            for (const { source, copy } of pairs) {
              const d = drafts[source.id];
              if (d)
                void desk.write(copy.id, {
                  mode: d.mode,
                  trials: d.trials?.map((row) => {
                    const resolveTurn = (turn?: Turn) =>
                      turn?.runId
                        ? (copy.turns.find((t) => t.runId === turn.runId) ??
                          turn)
                        : turn;
                    return {
                      ...row,
                      result: resolveTurn(row.result),
                      previous: resolveTurn(row.previous)
                    };
                  }),
                  terms: d.terms
                });
            }
            const preferred = pairs.find((p) => p.source.id === id) ?? pairs[0];
            if (preferred) select(preferred.copy.id);
            setNav("history");
            setQuery("");
          }}
        />
      )}
      {dialog === "backup" && saved && (
        <BackupDialog
          account={account}
          saved={complete ?? saved}
          locked={busy || dirty || !!error}
          close={() => {
            setDialog(undefined);
            setComplete(undefined);
          }}
          convert={(previous) => {
            if (previous) resolve(complete ?? saved, previous);
            else downgrade(complete);
            setDialog(undefined);
          }}
        />
      )}
      {pinText && (
        <Modal
          open
          title={t("pinSelection")}
          width={480}
          okText={t("fixed")}
          cancelText={t("cancel")}
          onCancel={() => setPinText(undefined)}
          okButtonProps={{
            disabled: here || !pinText.text.trim() || pinText.text.length > 4000
          }}
          onOk={() => {
            update({
              turns: current.turns.map((r, i) =>
                i === pinText.index
                  ? {
                      ...r,
                      scope: "fixed",
                      instruction: pinText.text.trim(),
                      remember: undefined
                    }
                  : r
              )
            });
            setPinText(undefined);
          }}
        >
          <Input.TextArea
            aria-label={t("instructions")}
            rows={6}
            value={pinText.text}
            onChange={(e) => setPinText({ ...pinText, text: e.target.value })}
          />
          <small>{pinText.text.length} / 4000</small>
        </Modal>
      )}
      {renaming && (
        <Modal
          open
          title={t("rename")}
          width={480}
          okText={t("confirm")}
          cancelText={t("cancel")}
          okButtonProps={{ disabled: !renaming.title.trim() }}
          onCancel={() => setRenaming(undefined)}
          onOk={() => {
            const { thread, title } = renaming;
            change((d) => ({
              ...d,
              threads: [
                {
                  ...(d.threads.find((row) => row.id === thread.id) ?? thread),
                  title: title.trim()
                },
                ...d.threads.filter((c) => c.id !== thread.id)
              ]
            }));
            setRenaming(undefined);
          }}
        >
          <Input
            value={renaming.title}
            aria-label={t("rename")}
            maxLength={100}
            onChange={(e) =>
              setRenaming({ ...renaming, title: e.target.value })
            }
          />
        </Modal>
      )}
      <Modal
        open={blocker.state === "blocked"}
        title={t("leave")}
        onCancel={() => blocker.reset?.()}
        onOk={() => blocker.proceed?.()}
        width={480}
      />
    </div>
  );
}
