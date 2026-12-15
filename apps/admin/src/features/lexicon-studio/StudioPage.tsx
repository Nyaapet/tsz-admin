import { Memory } from "./Memory";
import { baseName, memoryOverflow, requirements, templateLabel } from "./model";
import { StudioPane, useStudioLayout } from "./Panels";
import { TemplateEditor } from "./TemplateEditor";
import { useGallery } from "./useGallery";
import { useState, useRef, type ComponentRef } from "react";
import { useBlocker, useBeforeUnload } from "react-router-dom";
import {
  ArrowUp,
  Square,
  SquarePen,
  BookOpen,
  PanelLeft,
  PanelRight,
  Trash2,
  FileText,
  Pencil,
  Plus,
  Search,
  MessageSquare,
  FilePenLine,
  ListChecks,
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
import { Input } from "@tsz/ui/admin/forms";
import { Modal, Popconfirm } from "@tsz/ui/admin/overlays";
import { lexiconStudio } from "@/lib/auth";
import { useStudioT } from "./messages";
import { useStudio } from "./useStudio";
import { useConversation } from "./useConversation";
import {
  addVersion,
  accepts,
  freshThread,
  type Template,
  type Thread,
  type Turn
} from "./model";
import { References } from "./References";
import { Transcript } from "./Transcript";
import "./studio.css";

function Delete({
  onDelete,
  disabled
}: {
  onDelete: () => void;
  disabled: boolean;
}) {
  const t = useStudioT();
  return (
    <Popconfirm
      title={t("confirmDelete")}
      okText={t("deleteItem")}
      cancelText={t("cancel")}
      onConfirm={onDelete}
    >
      <Button
        disabled={disabled}
        size="small"
        type="text"
        aria-label={t("deleteItem")}
        icon={<Trash2 />}
      />
    </Popconfirm>
  );
}

export function StudioPage() {
  const t = useStudioT();
  const { data, change, error, dirty, retry } = useStudio(lexiconStudio);
  const [empty, setEmpty] = useState(freshThread);
  const [active, setActive] = useState<string>();
  const current =
    data?.threads.find((d) => d.id === active) ??
    (active ? empty : (data?.threads[0] ?? empty));
  const [query, setQuery] = useState("");
  const { side, setSide, panel, setPanel, narrow } = useStudioLayout();
  const attachment = useRef<HTMLInputElement>(null);
  const [replacement, setReplacement] = useState<string>();
  function adoptRules(text: string) {
    update({ rules: text });
    setPanel(true);
    setReplacement(undefined);
  }
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const question = drafts[current.id] ?? "";
  function setQuestion(text: string) {
    setDrafts((prev) => ({ ...prev, [current.id]: text }));
  }
  const [batches, setBatches] = useState<Record<string, string>>({});
  const batch = batches[current.id] ?? "";
  function setBatch(text: string) {
    setBatches((prev) => ({ ...prev, [current.id]: text }));
  }
  const [renaming, setRenaming] = useState<string>();
  const input = useRef<ComponentRef<typeof Input.TextArea>>(null);
  const [warning, setWarning] = useState("");
  const confirmedThreads = !dirty && !error ? data?.threads : undefined;
  const gallery = useGallery(current, setWarning, confirmedThreads);
  const { live, send, stop, resume, blocked, clearBlocked } = useConversation(
    lexiconStudio.chat,
    (id, turn, replaceIndex) =>
      change((d) => ({
        ...d,
        threads: d.threads.map((c) =>
          c.id === id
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
      }))
  );
  const busy = !!live;
  const leave =
    dirty ||
    busy ||
    Object.values(drafts).some(Boolean) ||
    Object.values(batches).some(Boolean);
  const blocker = useBlocker(leave);
  useBeforeUnload((e) => {
    if (leave) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
  function update(patch: Partial<Thread>) {
    const id = current.id;
    change((d) => ({
      ...d,
      threads: [
        { ...(d.threads.find((c) => c.id === id) ?? current), ...patch },
        ...d.threads.filter((c) => c.id !== id)
      ]
    }));
    setActive(id);
  }
  function select(id: string) {
    clearBlocked();
    // Preserve a navigation target without sending unsent text to the server.
    if ((question || batch) && !data?.threads.some((c) => c.id === current.id))
      update({});
    setActive(id);
    setWarning("");
    if (narrow) setSide(false);
  }
  function create(template?: Template) {
    const c = freshThread();
    if (template) {
      c.rules = template.text;
      c.name = template.name;
      c.section = template.section;
      c.title = templateLabel(template.name, template.version);
      change((d) => ({ ...d, threads: [c, ...d.threads] }));
    }
    setEmpty(c);
    select(c.id);
    setPanel(!!template);
    if (!template) input.current?.focus();
  }
  function run(
    questions: string[],
    mode: Turn["mode"],
    onCompleted?: (count: number) => void
  ) {
    if (!questions[0] || busy || !data) return;
    update({ title: current.title || questions[0].slice(0, 48) });
    setWarning("");
    gallery.keep();
    void send(current, questions, mode, onCompleted, gallery.images);
  }
  function submit(mode: Turn["mode"]) {
    const q =
      question.trim() ||
      (mode === "template"
        ? t("draft")
        : gallery.images.length
          ? t("imageQuestion")
          : "");
    if (!q || q.length > 4000) return;
    if (memoryOverflow(requirements(current))) {
      setWarning(t("contextLimit"));
      return;
    }
    run([q], mode);
    setQuestion("");
  }
  function edit(text: string) {
    if (question.trim()) text = question + "\n" + text;
    if (text.length > 4000) {
      setWarning(t("over"));
      return;
    }
    setQuestion(text);
    input.current?.focus();
  }
  function download() {
    const link = document.createElement("a");
    link.download = "lexicon-studio.json";
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" })
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  function match(text: string) {
    return text.toLowerCase().includes(query.trim().toLowerCase());
  }
  const chats =
    data?.threads.filter(
      (c) =>
        match(c.title) ||
        c.turns.some((r) => match(r.question) || match(r.answer))
    ) ?? [];
  const templates =
    data?.templates.filter((v) => match(v.name) || match(v.text)) ?? [];
  const items = data?.library.filter((r) => match(r.name)) ?? [];
  const currentVersion = data?.templates.find(
    (v) =>
      v.section === current.section &&
      v.name === current.name.trim() &&
      v.text === current.rules.trim()
  );
  const initial = !current.turns.length && !live;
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
                  busy={busy}
                  update={(patch) => {
                    update(patch);
                    clearBlocked();
                    setWarning("");
                  }}
                />
              )}
              {data && !error && (
                <span
                  className="studio-sync"
                  role="status"
                  aria-label={dirty ? t("saving") : t("saved")}
                  title={dirty ? t("saving") : t("saved")}
                >
                  {dirty ? <LoaderCircle /> : <CloudCheck />}
                  <span>{dirty ? t("saving") : t("saved")}</span>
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
                disabled={busy || !data}
                icon={<SquarePen />}
                onClick={() => create()}
              >
                <span>{t("newChat")}</span>
              </Button>
            </>
          }
        />
      </div>
      {error && (
        <Alert
          type="error"
          title={t(error)}
          action={
            <Space wrap>
              {data && <Button onClick={download}>{t("download")}</Button>}
              {error === "conflict" ? (
                <Popconfirm
                  title={t("reload")}
                  onConfirm={() => {
                    retry();
                    setDrafts({});
                    setBatches({});
                    setActive(undefined);
                    setEmpty(freshThread());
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
            <Input
              type="search"
              prefix={<Search />}
              aria-label={t("search")}
              placeholder={t("search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              allowClear
            />
            {query && !templates.length && !chats.length && !items.length && (
              <p>{t("noMatches")}</p>
            )}
            {(!query || templates.length > 0) && <h2>{t("templates")}</h2>}
            {templates.map((v) => (
              <div key={v.id} className="studio-row studio-template-row">
                <Button
                  type="text"
                  disabled={busy}
                  title={t("use") + " · " + v.name + " · " + t(v.section)}
                  icon={<BookOpen />}
                  onClick={() => create(v)}
                >
                  <span className="studio-version">
                    <span>{baseName(v.name)}</span>
                    <small>
                      {t(v.section)} · V{v.version}
                    </small>
                  </span>
                </Button>
                <Delete
                  disabled={busy}
                  onDelete={() =>
                    change((d) => ({
                      ...d,
                      templates: d.templates.filter((x) => x.id !== v.id)
                    }))
                  }
                />
              </div>
            ))}
            {!templates.length && !query && (
              <Button
                type="text"
                icon={<Plus />}
                onClick={() => {
                  setPanel(true);
                }}
              >
                {t("createTemplate")}
              </Button>
            )}
            {items.length > 0 && <h2>{t("library")}</h2>}
            {items.map((r) => (
              <div key={data.library.indexOf(r)} className="studio-row">
                <Button
                  type="text"
                  title={t("cite") + " · " + r.name}
                  disabled={
                    busy ||
                    current.references.some(
                      (x) => x.name === r.name && x.text === r.text
                    )
                  }
                  icon={<FileText />}
                  onClick={() => {
                    const next = [...current.references, r];
                    if (accepts(next)) {
                      update({ references: next });
                      setWarning("");
                      if (narrow) setSide(false);
                    } else setWarning(t("limit"));
                  }}
                >
                  {r.name}
                </Button>
                <Delete
                  disabled={busy}
                  onDelete={() =>
                    change((d) => ({
                      ...d,
                      library: d.library.filter((x) => x !== r)
                    }))
                  }
                />
              </div>
            ))}
            {(!query || chats.length > 0) && <h2>{t("history")}</h2>}
            {!query && chats.length === 0 && (
              <p className="studio-empty">{t("emptyChats")}</p>
            )}
            {chats.map((c) => (
              <div
                key={c.id}
                className="studio-row"
                data-current={c.id === current.id}
              >
                <Button
                  type="text"
                  disabled={busy}
                  icon={<MessageSquare />}
                  aria-current={current.id === c.id ? "true" : undefined}
                  title={c.title || t("newChat")}
                  onClick={() => select(c.id)}
                >
                  {c.title || t("newChat")}
                </Button>
                {c.id === current.id && (
                  <Button
                    size="small"
                    type="text"
                    icon={<Pencil />}
                    aria-label={t("rename")}
                    disabled={busy}
                    onClick={() => setRenaming(c.title)}
                  />
                )}
                <Delete
                  disabled={busy}
                  onDelete={() => {
                    change((d) => ({
                      ...d,
                      threads: d.threads.filter((x) => x.id !== c.id)
                    }));
                    gallery.discard(c.id);
                    setDrafts((prev) => ({ ...prev, [c.id]: "" }));
                    setBatches((prev) => ({ ...prev, [c.id]: "" }));
                    if (c.id === current.id) create();
                  }}
                />
              </div>
            ))}
          </StudioPane>
          <Card className="studio-main" role="region" aria-label={t("chat")}>
            {!initial && (
              <Transcript
                key={current.id}
                turns={current.turns}
                resume={(index) => {
                  void resume(current, index, gallery.images);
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
            )}
            <div className="studio-prompt" data-initial={initial}>
              {initial && <h2>{t("intro")}</h2>}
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
                disabled={busy}
                fileInput={attachment}
                references={current.references}
                images={gallery.images}
                setImages={(next) => {
                  gallery.select(next);
                  if (!data.threads.some((c) => c.id === current.id))
                    update({});
                }}
                library={data.library}
                pin={(ref) =>
                  change((d) => ({ ...d, library: [ref, ...d.library] }))
                }
                change={(references) => update({ references })}
              >
                {(attach, reading) => (
                  <>
                    {current.rules.trim() && (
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
                    <Input.TextArea
                      ref={input}
                      aria-label={t("chat")}
                      maxLength={4000}
                      autoSize={{ minRows: 1, maxRows: 7 }}
                      value={question}
                      placeholder={t("placeholder")}
                      onChange={(e) => setQuestion(e.target.value)}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          if (!busy && !reading) submit("chat");
                        }
                      }}
                    />
                    <div className="studio-bar">
                      {attach}
                      <Button
                        icon={<FilePenLine />}
                        aria-label={t("template")}
                        title={t("template")}
                        type="text"
                        disabled={
                          busy ||
                          reading ||
                          (!question.trim() &&
                            !current.turns.length &&
                            !gallery.images.length &&
                            !current.references.length &&
                            !current.rules)
                        }
                        onClick={() => submit("template")}
                      >
                        <span>{t("template")}</span>
                      </Button>
                      <Button
                        type="text"
                        icon={<ListChecks />}
                        aria-label={t("preview")}
                        title={t("preview")}
                        disabled={busy || reading || !question.trim()}
                        onClick={() => submit("preview")}
                      >
                        <span>{t("preview")}</span>
                      </Button>
                      {busy ? (
                        <Button
                          className="studio-send"
                          title={t("stop")}
                          aria-label={t("stop")}
                          icon={<Square />}
                          onClick={stop}
                        />
                      ) : (
                        <Button
                          className="studio-send"
                          title={t("send")}
                          aria-label={t("send")}
                          icon={<ArrowUp />}
                          onClick={() => submit("chat")}
                          disabled={
                            reading ||
                            (!question.trim() && !gallery.images.length)
                          }
                        />
                      )}
                    </div>
                  </>
                )}
              </References>
              {initial &&
                !question &&
                !gallery.images.length &&
                !current.references.length &&
                !current.rules && (
                  <div className="studio-guides">
                    <Button
                      icon={<Paperclip />}
                      onClick={() => {
                        edit(t("guide1"));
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
              busy={busy}
              dirty={dirty}
              update={update}
              backToChat={() => {
                setPanel(false);
                if (!narrow) input.current?.focus();
              }}
              batch={batch}
              setBatch={setBatch}
              save={() => {
                const templates = addVersion(
                  data.templates,
                  current.name,
                  current.section,
                  current.rules
                );
                change((d) => ({ ...d, templates }));
                setQuery("");
                if (window.innerWidth >= 1250) setSide(true);
              }}
              preview={(list) => {
                run(
                  list.map((word) => t("previewWord", { word })),
                  "preview",
                  (count) => setBatch(list.slice(count).join("\n"))
                );
                if (narrow) setPanel(false);
              }}
            />
          </StudioPane>
        </div>
      )}
      <Modal
        open={replacement !== undefined}
        title={t("applyReview")}
        width={480}
        okText={t("replace")}
        cancelText={t("cancel")}
        onCancel={() => setReplacement(undefined)}
        onOk={() => {
          if (replacement) adoptRules(replacement);
        }}
      >
        <div className="studio-replacement">{replacement}</div>
      </Modal>
      <Modal
        open={renaming !== undefined}
        title={t("rename")}
        width={480}
        onCancel={() => setRenaming(undefined)}
        onOk={() => {
          if (renaming?.trim()) update({ title: renaming.trim() });
          setRenaming(undefined);
        }}
      >
        <Input
          value={renaming ?? ""}
          aria-label={t("rename")}
          maxLength={100}
          onChange={(e) => setRenaming(e.target.value)}
        />
      </Modal>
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
