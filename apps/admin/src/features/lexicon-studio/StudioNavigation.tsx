import { RemoteThreads, type RemoteList } from "./RemoteThreads";
import { useState, useDeferredValue } from "react";
import {
  templateGroups,
  removeVersion,
  searchThreads,
  excerpt,
  type SearchHit
} from "./workspace";
import { Button } from "@nyaapet/ui/admin/display";
import { Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Popconfirm, Dropdown, Modal } from "@nyaapet/ui/admin/overlays";
import {
  BookOpen,
  Trash2,
  FileText,
  Ellipsis,
  Pin,
  Archive,
  Plus,
  Search,
  MessageSquare
} from "lucide-react";
import {
  baseName,
  type Studio,
  type Thread,
  type Template,
  type Reference
} from "./model";
import { hasInput, type Draft } from "./useDesk";
import { useStudioT } from "./messages";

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

export type StudioTab = "history" | "templates" | "library";
export function StudioNavigation({
  nav,
  remote,
  setNav,
  query,
  setQuery,
  data,
  current,
  localThreads,
  unresolved,
  drafts,
  running,
  progress,
  select,
  create,
  change,
  openEditor,
  remove,
  rename,
  openBranch,
  locate,
  backup,
  cite
}: {
  nav: StudioTab;
  remote?: RemoteList;
  setNav: (v: StudioTab) => void;
  query: string;
  setQuery: (v: string) => void;
  data: Studio;
  current: Thread;
  localThreads: Thread[];
  unresolved: Set<string>;
  drafts: Record<string, Draft>;
  running?: string;
  progress?: string;
  select: (id: string) => void;
  create: (template: Template) => void;
  change: (fn: (data: Studio) => Studio) => void;
  openEditor: () => void;
  remove: (id: string) => void;
  rename: (c: Thread) => void;
  openBranch: (c: Thread, count: number) => void;
  locate: (hit: SearchHit) => void;
  backup: () => void;
  cite: (r: Reference) => void;
}) {
  const t = useStudioT();
  const busy = !!running;
  const [archive, setArchive] = useState(false);
  const [deletion, setDeletion] = useState<Thread>();
  const [limit, setLimit] = useState(30);
  const term = useDeferredValue(query.trim());
  function manage(c: Thread, key: string) {
    if (key === "delete") {
      setDeletion(c);
      return;
    }
    if (key === "rename") {
      rename(c);
      return;
    }
    if (key === "rules" || key === "branch") {
      openBranch(c, key === "rules" ? 0 : c.turns.length);
      return;
    }
    change((d) => ({
      ...d,
      threads: d.threads.map((row) =>
        row.id !== c.id
          ? row
          : key === "pin"
            ? { ...row, pinned: !row.pinned }
            : { ...row, archived: !row.archived }
      )
    }));
    if (key === "archive" && c.archived) setArchive(false);
  }
  function status(id: string) {
    const draft = drafts[id];
    if (running === id)
      return (
        <small>
          {t("busy")} {progress}
        </small>
      );
    if (!draft || !hasInput(draft)) return null;
    const rows = draft.trials;
    return (
      <small>
        {rows?.length
          ? t("trialStatus", {
              count: rows.filter((r) => r.status === "done").length,
              total: rows.length
            })
          : t("activeDraft")}
      </small>
    );
  }
  const loaded = new Set(data.threads.map((row) => row.id));
  const all = [...localThreads, ...data.threads];
  const hits = term ? searchThreads(all, drafts, term) : [];
  const priority = (c: Thread) => {
    const d = drafts[c.id];
    if (c.pinned) return 0;
    if (
      c.id === running ||
      d?.pending ||
      d?.chat ||
      d?.template ||
      d?.trials?.some((r) => r.status !== "done") ||
      (d?.terms && !d.trials?.length)
    )
      return 1;
    return 2;
  };
  const chats = all
    .filter((c) => !!c.archived === archive)
    .sort((a, b) => priority(a) - priority(b));
  const templates = term
    ? data.templates.filter(
        (v) => excerpt(v.name, term) || excerpt(v.text, term)
      )
    : data.templates;
  const items = term
    ? data.library.filter((r) => excerpt(r.name, term) || excerpt(r.text, term))
    : data.library;
  const renderVersion = (v: Template) => (
    <div key={v.id} className="studio-row studio-template-row">
      <Button
        type="text"
        title={t("use") + " · " + v.name + " · " + t(v.section)}
        icon={<BookOpen />}
        onClick={() => create(v)}
      >
        <span className="studio-version">
          <span>{baseName(v.name)}</span>
          <small>
            {t(v.section)} · V{v.version}
          </small>
          {term && <small>{excerpt(v.text, term)}</small>}
        </span>
      </Button>
      <Delete
        disabled={busy}
        onDelete={() => change((d) => removeVersion(d, v.id))}
      />
    </div>
  );
  return (
    <>
      <Segmented
        aria-label={t("workspace")}
        value={nav}
        options={[
          { value: "history", label: t("chat") },
          { value: "templates", label: t("templatesTab") },
          { value: "library", label: t("materialsTab") }
        ]}
        onChange={(next) => {
          setNav(next);
          setQuery("");
        }}
      />
      <Input
        type="search"
        prefix={<Search />}
        aria-label={t("search")}
        placeholder={t("search")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(30);
        }}
        allowClear
      />
      {term &&
        !remote &&
        !templates.length &&
        !hits.length &&
        !items.length && <p>{t("noMatches")}</p>}
      {(term ? templates.length > 0 : nav === "templates") && (
        <>
          <h2>{t("templates")}</h2>
          {templateGroups(templates).map(([latest, ...rest]) => (
            <div key={latest!.id}>
              {renderVersion(latest!)}
              {!!rest.length && (
                <details open={!!term}>
                  <summary>
                    {t("versions")} · {rest.length}
                  </summary>
                  {rest.map(renderVersion)}
                </details>
              )}
            </div>
          ))}
          {!templates.length && !query && (
            <Button
              type="text"
              icon={<Plus />}
              onClick={() => {
                openEditor();
              }}
            >
              {t("createTemplate")}
            </Button>
          )}
        </>
      )}
      {(term ? items.length > 0 : nav === "library") && (
        <>
          <h2>{t("library")}</h2>
          {!items.length && <p>{t("noMaterials")}</p>}
          {items.map((r) => (
            <div key={data.library.indexOf(r)} className="studio-row">
              <Button
                type="text"
                title={t("cite") + " · " + r.name}
                disabled={
                  running === current.id ||
                  current.references.some(
                    (x) => x.name === r.name && x.text === r.text
                  )
                }
                icon={<FileText />}
                onClick={() => cite(r)}
              >
                <span className="studio-version">
                  <span>{r.name}</span>
                  {term && <small>{excerpt(r.text, term)}</small>}
                </span>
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
        </>
      )}
      {term
        ? (remote || hits.length > 0) && (
            <>
              <h2>
                {t("history")}
                {!remote && " · " + hits.length}
              </h2>
              {hits.slice(0, limit).map(({ thread: c, ...hit }, idx) => (
                <div key={idx} className="studio-row studio-template-row">
                  <Button
                    type="text"
                    onClick={() => locate({ thread: c, ...hit })}
                  >
                    <span className="studio-version">
                      <span>{c.title || t("newChat")}</span>
                      <small>
                        {c.archived ? t("archived") + " · " : ""}
                        {hit.index !== undefined
                          ? t("matchAt", { count: hit.index + 1 })
                          : t(
                              hit.kind === "title" ? "chatTitle" : hit.kind
                            )}{" "}
                        · {hit.text}
                      </small>
                    </span>
                  </Button>
                </div>
              ))}
              {remote && (
                <RemoteThreads
                  remote={remote}
                  hasLocal={!!(hits.length || items.length || templates.length)}
                  term={term}
                  archived={archive}
                  loaded={loaded}
                />
              )}
              {hits.length > limit && (
                <Button type="link" onClick={() => setLimit(limit + 30)}>
                  {t("resultsMore")}
                </Button>
              )}
            </>
          )
        : nav === "history" && (
            <>
              <div className="studio-nav-tools">
                <h2>{t(archive ? "archived" : "history")}</h2>
                <Button
                  type="text"
                  size="small"
                  icon={<Archive />}
                  aria-pressed={archive}
                  onClick={() => setArchive(!archive)}
                >
                  {t(archive ? "showActive" : "archived")}
                </Button>
              </div>
              {!chats.length && !remote && (
                <p className="studio-empty">
                  {t(archive ? "noArchive" : "emptyChats")}
                </p>
              )}
              {chats.map((c) => {
                const stored = data.threads.includes(c);
                const active = c.id === current.id;
                const locked = running === c.id;
                return (
                  <div key={c.id} className="studio-row" data-current={active}>
                    <Button
                      type="text"
                      icon={c.pinned ? <Pin /> : <MessageSquare />}
                      aria-current={active ? "true" : undefined}
                      title={c.title || t("newChat")}
                      loading={remote?.pending === c.id}
                      onClick={() => select(c.id)}
                    >
                      <span className="studio-version">
                        <span>{c.title || t("newChat")}</span>
                        {status(c.id)}
                      </span>
                    </Button>
                    {!unresolved.has(c.id) && (
                      <Dropdown
                        trigger={["click"]}
                        placement="bottomRight"
                        menu={{
                          items: [
                            {
                              key: "rename",
                              label: t("rename"),
                              disabled: locked
                            },
                            ...(stored
                              ? [
                                  {
                                    key: "pin",
                                    label: t(c.pinned ? "unpinChat" : "pinChat")
                                  },
                                  {
                                    key: "archive",
                                    label: t(
                                      c.archived ? "unarchive" : "archive"
                                    ),
                                    disabled: locked
                                  },
                                  {
                                    key: "rules",
                                    label: t("rulesOnly"),
                                    disabled: !c.rules.trim()
                                  },
                                  {
                                    key: "branch",
                                    label: t("branch"),
                                    disabled: !c.turns.length || locked
                                  }
                                ]
                              : []),
                            {
                              key: "delete",
                              label: t("deleteChat"),
                              danger: true,
                              disabled: locked
                            }
                          ],
                          onClick: ({ key }) => manage(c, key)
                        }}
                      >
                        <Button
                          aria-label={
                            t("more") + " · " + (c.title || t("newChat"))
                          }
                          type="text"
                          size="small"
                          icon={<Ellipsis />}
                        />
                      </Dropdown>
                    )}
                  </div>
                );
              })}
              {remote && (
                <RemoteThreads
                  remote={remote}
                  hasLocal={!!chats.length}
                  term=""
                  archived={archive}
                  loaded={new Set(all.map((c) => c.id))}
                />
              )}
              <Button size="small" type="text" onClick={backup}>
                {t("compatibility")}
              </Button>
            </>
          )}
      <Modal
        width={480}
        open={!!deletion}
        title={t("deleteChat")}
        okText={t("deleteChat")}
        cancelText={t("cancel")}
        okButtonProps={{
          danger: true,
          disabled: !!running && running === deletion?.id
        }}
        onCancel={() => setDeletion(undefined)}
        onOk={() => {
          if (deletion) remove(deletion.id);
          setDeletion(undefined);
        }}
      >
        <strong>{deletion?.title || t("newChat")}</strong>
        <p>{t("deleteImpact")}</p>
      </Modal>
    </>
  );
}
