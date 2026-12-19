import {
  Sparkles,
  Pencil,
  PanelRightOpen,
  X,
  ArrowRight,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { Modal } from "@tsz/ui/admin/overlays";
import { EditCandidate } from "./EditCandidate";
import { rowId } from "./review";
import { useState, useRef } from "react";
import { Button, Card, Space, Tag, Alert } from "@tsz/ui/admin/display";
import { Checkbox, Select, Segmented } from "@tsz/ui/admin/forms";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "../formGenerationMessages";
import { exampleLevels } from "../sentenceModel";
import { panelOf, type ImportRow } from "./merge";
import type { YuqueController } from "./useYuque";
import { Candidate } from "./Candidate";
import "./yuque.css";

export function DocumentBar({
  reader,
  busy
}: {
  reader: YuqueController;
  busy: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { state, loaded, read } = reader;
  if (!state) return null;
  return (
    <div className="yuque-bar">
      {state.error ? <Alert type="error" title={t(state.error)} /> : null}
      <Space wrap>
        {state.reading ? (
          <div className="yuque-reading-task" role="status">
            <Button loading type="text">
              {t(
                state.link.youdao
                  ? "y_youdaoReading"
                  : state.link.file
                    ? "y_officeReading"
                    : "y_reading"
              )}
            </Button>
            <span>
              {state.link.youdao
                ? state.link.url
                : t(state.link.file ? "y_officeLocal" : "y_readingHint")}
            </span>
          </div>
        ) : (
          <strong>
            {loaded?.doc.title ?? state.link.file?.name ?? state.link.url}
          </strong>
        )}

        {!state.reading && (
          <Button
            size="small"
            disabled={busy}
            onClick={() =>
              state.link.file ? reader.pickFile() : void read(state.link)
            }
          >
            {t(
              state.link.file
                ? "y_officePick"
                : state.error
                  ? "y_retry"
                  : state.link.youdao
                    ? "y_youdaoAgain"
                    : "y_refresh"
            )}
          </Button>
        )}
      </Space>
    </div>
  );
}
const review = (r: ImportRow) =>
  r.status === "conflict" || r.status === "review";
function sourceLink(url: string, anchor: string) {
  return url + (anchor ? "#" + encodeURIComponent(anchor) : "");
}
function canEdit(row: ImportRow, reader: YuqueController) {
  return !!row.content && (row.status !== "same" || !!reader.edits[rowId(row)]);
}
function Row({
  row,
  reader,
  sense,
  edit,
  advance
}: {
  row: ImportRow;
  reader: YuqueController;
  sense?: ImportRow;
  edit?: (row: ImportRow) => void;
  advance?: (row: ImportRow) => void;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { choices, decide } = reader;
  const candidate = sense ?? row;
  const ai = reader.ai;
  const suggestion = ai.suggestion(row.key);
  const accept = ai.picks[row.key];
  const current =
    choices[row.key] ??
    (row.choice === "sub"
      ? choices["sub:" + row.number + ":new"]
      : undefined) ??
    "";
  const set = (v: string) => {
    decide((prev) => ({ ...prev, [row.key]: v }));
    if (
      v &&
      reader.view.auto &&
      review(row) &&
      (row.choice === "level" || row.choice === "sub")
    )
      advance?.(row);
  };
  const label =
    row.field === "warning" ||
    row.field === "context" ||
    row.field === "level" ||
    row.field === "sub"
      ? t(`y_${row.field}`)
      : editor(`entry_ai_${row.field}`);
  const options =
    row.choice === "level"
      ? exampleLevels.map((v) => ({ value: v, label: v }))
      : (row.options ?? []);
  const omit = "omit:" + row.itemKey;
  return (
    <li
      className="yuque-row"
      data-row={row.key}
      data-focused={reader.view.source === row.key}
    >
      <div className="yuque-pick">
        {row.itemKey && row.status !== "same" && (
          <Checkbox
            checked={!choices[omit]}
            aria-label={t("y_choose", { name: row.after })}
            onChange={(e) =>
              decide((prev) => ({
                ...prev,
                [omit]: e.target.checked ? "" : "skip"
              }))
            }
          />
        )}
      </div>
      <div className="yuque-value">
        {!sense && !row.content && (
          <span className="yuque-secondary">{label}</span>
        )}
        {row.before && row.before !== row.after && row.status !== "same" && (
          <div className="yuque-before">
            {t("y_before")} · {row.before}
          </div>
        )}
        <Candidate row={candidate} />
        {suggestion && (
          <div className="yuque-suggestion">
            <Tag color="processing">
              {t("y_aiSuggestion")} ·{" "}
              {row.options?.find((o) => o.value === suggestion.value)?.label ??
                suggestion.value}
            </Tag>
            <span>{suggestion.reason}</span>
            {accept ? (
              <Button
                type="link"
                size="small"
                aria-label={t("y_aiAccept") + " · " + row.after}
                onClick={() => set(accept)}
              >
                {t("y_aiAccept")}
              </Button>
            ) : (
              current && (
                <span>
                  {t(
                    current === suggestion.value ? "y_aiAccepted" : "y_aiManual"
                  )}
                </span>
              )
            )}
          </div>
        )}
        {row.status === "review" && !row.choice && (
          <small>{t("y_unchanged")}</small>
        )}
      </div>
      <div className="yuque-actions">
        {row.status !== "add" && !(row.status === "review" && row.choice) && (
          <Tag color={review(row) ? "warning" : "default"}>
            {t(`y_${row.status}`)}
          </Tag>
        )}
        {row.choice === "use" ? (
          <Checkbox
            checked={choices[row.key] === "use"}
            onChange={(e) => set(e.target.checked ? "use" : "")}
          >
            {t(row.append ? "y_append" : "y_use")}
          </Checkbox>
        ) : (
          row.choice && (
            <Select
              aria-label={label + " · " + row.after}
              size="small"
              value={current}
              onChange={(v: string) => set(v)}
              options={[
                {
                  value: "",
                  label: t(
                    row.choice === "level"
                      ? "y_exampleLevel"
                      : row.choice === "sub"
                        ? "y_matchSub"
                        : "y_review"
                  )
                },
                ...(row.choice === "sense"
                  ? [{ value: "new", label: t("y_new") }]
                  : []),
                ...options,
                { value: "skip", label: t("y_unassessed") }
              ]}
            />
          )
        )}
      </div>
      <div className="yuque-source">
        {edit && canEdit(candidate, reader) && (
          <Button
            type="text"
            size="small"
            title={t("y_edit")}
            aria-label={t("y_edit") + " · " + candidate.after}
            icon={<Pencil />}
            onClick={() => edit(candidate)}
          />
        )}
        <Button
          type="text"
          size="small"
          icon={<PanelRightOpen />}
          aria-label={t("y_show") + " · " + row.after}
          title={t("y_side")}
          onClick={() =>
            reader.setView((prev) => ({
              ...prev,
              source: prev.source === row.key ? undefined : row.key
            }))
          }
        />
      </div>
    </li>
  );
}
function ReviewBar({ reader }: { reader: YuqueController }) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { ai } = reader;
  return (
    <div className="yuque-ai" role="region" aria-label={t("y_aiRun")}>
      <Sparkles aria-hidden="true" />
      <div className="yuque-ai-summary">
        <strong>
          {ai.running
            ? t("y_aiReviewing")
            : ai.batchCount
              ? t("y_aiAdopted", { count: ai.batchCount })
              : ai.ready && !ai.remaining
                ? t("y_aiReady", { count: ai.ready })
                : t("y_aiCount", {
                    examples: ai.examples,
                    subs: ai.subcategories
                  })}
        </strong>
        <span role="status">
          {ai.batchCount
            ? t("y_aiPreview")
            : ai.issue
              ? t(ai.issue)
              : !ai.enabled && !ai.ready
                ? t("y_aiOffline")
                : t("y_aiScope")}
        </span>
      </div>
      <Space wrap>
        {ai.running ? (
          <Button onClick={ai.cancel}>{editor("cancel")}</Button>
        ) : (
          ai.remaining > 0 && (
            <Button disabled={!ai.enabled} onClick={() => void ai.run()}>
              {ai.ready || ai.issue
                ? t("y_aiMissing", { count: ai.remaining })
                : t("y_aiRun")}
            </Button>
          )
        )}
        {ai.batchCount > 0 && (
          <Button onClick={ai.undoBatch}>{t("y_aiUndo")}</Button>
        )}
        {ai.ready > 0 && (
          <Button
            disabled={ai.running}
            onClick={() => {
              ai.adopt();
              reader.setView((v) => ({ ...v, filter: "all" }));
            }}
          >
            {t("y_aiAll", { count: ai.ready })}
          </Button>
        )}
      </Space>
    </div>
  );
}
export function ImportView({
  reader,
  examples
}: {
  reader: YuqueController;
  examples: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const [outline, setOutline] = useState(false);
  const { view, setView, choices } = reader;
  const { filter, sense, restrict } = view;
  const [editing, edit] = useState<ImportRow>();
  const [batch, setBatch] = useState<ImportRow[]>([]);
  const [grade, setGrade] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const last = useRef("");
  const { loaded, plan, plans, stale, compare, decide } = reader;
  const panel = plans?.panel;
  const linked =
    plans?.single?.rows.filter(
      (r) => r.content && r.status === "add" && panelOf(r) !== panel
    ).length ?? 0;
  if (!loaded) return null;
  const { link, tagError } = loaded;
  const doc = plans?.doc ?? loaded.doc;
  const blocks = doc.blocks;
  const anchor = link.anchor
    ? blocks.find((b) => b.anchor === link.anchor)
    : undefined;
  const details = anchor
    ? blocks.filter(
        (b) =>
          b.kind !== "heading" &&
          (anchor.kind === "heading"
            ? b.path === anchor.path || b.path.startsWith(anchor.path + " / ")
            : b === anchor)
      )
    : [];
  const tableCount = blocks.filter((b) => b.rows).length;
  const scores = doc.senses
    .flatMap((s) => s.equivalents)
    .filter((r) => Number(r.score) === 100).length;
  const allRows = plan?.rows ?? [];
  const rows = allRows.filter((row) =>
    sense
      ? row.number === sense
      : panelOf(row) === panel && (!restrict || row.number === restrict)
  );
  const isModified = (r: ImportRow) =>
    !!reader.edits[rowId(r)] || !!choices[r.key];
  const visible = rows.filter(
    (r) =>
      filter === "all" ||
      (filter === "pending"
        ? review(r)
        : filter === "edited"
          ? isModified(r)
          : r.status === "add")
  );
  function focus(r: ImportRow) {
    last.current = r.key;
    const key = panelOf(r);
    if (key === "warning") return;
    if (!rows.includes(r) || !visible.includes(r))
      setView((prev) => ({
        ...prev,
        panel: key,
        sense: prev.sense ? r.number : undefined,
        restrict: undefined,
        filter: "pending",
        source: prev.source ? r.key : undefined
      }));
    else if (view.source) setView((prev) => ({ ...prev, source: r.key }));
    requestAnimationFrame(() => {
      const el = Array.from(
        container.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []
      ).find((node) => node.dataset.row === r.key);
      el?.scrollIntoView?.({ block: "nearest" });
      el?.querySelector<HTMLElement>('[role="combobox"],button')?.focus({
        preventScroll: true
      });
    });
  }
  function advance(current?: ImportRow) {
    const pendingRows = current
      ? visible.filter(review)
      : allRows.filter((r) => {
          const key = panelOf(r);
          return (
            review(r) && key !== "warning" && plans?.selected.includes(key)
          );
        });
    const i = pendingRows.findIndex(
      (r) => r.key === (current?.key ?? last.current)
    );
    const next = pendingRows[i + 1] ?? pendingRows[0];
    if (next && next !== current) focus(next);
  }
  const warnings = allRows.filter((row) => row.field === "warning");
  const pending = rows.filter(review);
  // A subcategory selector belongs on its sense unless the sense itself needs a decision.
  const pairedSenses = new Map<string, ImportRow>();
  if (sense || panel === "senses") {
    const subNumbers = new Set(
      visible.filter((r) => r.choice === "sub").map((r) => r.number)
    );
    for (const row of rows) {
      if (
        row.field === "senses" &&
        row.number &&
        !row.choice &&
        subNumbers.has(row.number)
      )
        pairedSenses.set(row.number, row);
    }
  }
  const missing = visible.filter(
    (r) => r.choice === "level" && r.status === "review" && !choices[r.key]
  );
  const partCount = pending.filter((row) => row.choice === "sub").length;
  const nextSteps = [
    missing.length ? t("y_missingLevels", { count: missing.length }) : "",
    partCount ? t("y_missingParts", { count: partCount }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  const groups = sense
    ? (plans?.available ?? []).map((key) => ({
        key,
        label: editor(`entry_ai_${key}`),
        items: visible.filter((r) => panelOf(r) === key)
      }))
    : panel === "senses" || panel === "forms" || panel === "groups"
      ? [{ key: panel, label: "", items: visible }]
      : doc.senses.map((s) => ({
          key: s.number,
          label: s.number + " · " + s.label,
          items: visible.filter((r) => r.number === s.number)
        }));
  const selectedRow = allRows.find((r) => r.key === view.source);
  const sourceItem =
    selectedRow?.choice === "sub"
      ? (pairedSenses.get(selectedRow.number ?? "") ?? selectedRow)
      : selectedRow;
  const startBatch = (list: ImportRow[]) => {
    setBatch(list);
    setGrade("");
  };
  const changeView = (number?: string) => {
    setView((prev) => ({
      ...prev,
      sense: number,
      restrict: undefined,
      filter: "all",
      source: undefined
    }));
    container.current?.scrollTo?.(0, 0);
  };
  return (
    <div
      ref={container}
      className="yuque-preview"
      role="region"
      aria-label={t(
        link.youdao
          ? "y_youdaoPreview"
          : link.file
            ? "y_officePreview"
            : "y_preview"
      )}
      tabIndex={0}
    >
      <div className="yuque-document">
        <h2>{doc.headword}</h2>
        <span className="yuque-secondary">{doc.title}</span>
        {link.file && (
          <Tag>{/\.pages$/i.test(link.file.name) ? "Pages" : "Word"}</Tag>
        )}
        {visible.length > 0 && (
          <Button
            size="small"
            icon={<PanelRightOpen />}
            onClick={() =>
              setView((prev) => ({
                ...prev,
                source: sourceItem ? undefined : visible[0]?.key
              }))
            }
          >
            {t(sourceItem ? "y_sideOff" : "y_side")}
          </Button>
        )}
        <Button
          type="link"
          size="small"
          aria-expanded={outline}
          onClick={() => setOutline(!outline)}
        >
          {t("y_outline")} · {t("y_tables", { count: tableCount })}
        </Button>
        {!link.file && (
          <a
            href={sourceLink(link.url, link.anchor)}
            target="_blank"
            rel="noreferrer"
          >
            {t("y_open")}
          </a>
        )}
      </div>
      {link.file && (
        <span className="yuque-secondary">{t("y_officeLocal")}</span>
      )}
      {outline && (
        <Card size="small">
          <div className="yuque-outline">
            {" "}
            {blocks.map((b, i) =>
              b.kind === "heading" ? (
                <h3 key={i}>{b.text}</h3>
              ) : (
                <details key={i}>
                  <summary>
                    {t(`y_${b.kind}`)} · {b.text.split("\n")[0]?.slice(0, 65)}
                  </summary>
                  {link.file ? (
                    <span>{b.path}</span>
                  ) : (
                    <a
                      href={sourceLink(link.url, b.anchor)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {b.path}
                    </a>
                  )}
                  <p>{b.text}</p>
                </details>
              )
            )}
          </div>
        </Card>
      )}
      {import.meta.env.DEV &&
        import.meta.env.VITE_YUQUE_LOCAL_PREVIEW === "true" &&
        scores > 0 && <Alert type="warning" title={t("y_local")} />}
      {anchor ? (
        <Card
          size="small"
          title={
            <h2>
              {t("y_anchor")} · {anchor.section}
            </h2>
          }
        >
          <div className="yuque-excerpt">
            {details.slice(0, 10).map((b, i) => (
              <p key={i}>
                {b.text.slice(0, 1300)}
                {b.text.length > 1300 ? "…" : ""}
              </p>
            ))}
          </div>
        </Card>
      ) : link.anchor ? (
        <Alert type="info" title={t("y_missing")} />
      ) : null}
      {plans &&
        (reader.ai.examples + reader.ai.subcategories > 0 ||
          reader.ai.batchCount > 0 ||
          reader.ai.running ||
          reader.ai.ready > 0) && <ReviewBar reader={reader} />}
      {reader.storageError && <Alert type="warning" title={t("y_storage")} />}
      {reader.notice && !stale && (
        <Alert
          type={
            ["y_rebased", "y_invalidUndo", "y_changedSource"].includes(
              reader.notice
            )
              ? "warning"
              : "success"
          }
          title={t(reader.notice)}
        />
      )}
      {stale && (
        <Alert
          type="warning"
          title={t("y_stale")}
          action={<Button onClick={compare}>{t("y_compare")}</Button>}
        />
      )}
      {plan?.blocked && (
        <Alert type="warning" title={plan.reason ?? t(`y_${plan.blocked}`)} />
      )}
      {plan && (!plan.blocked || plan.blocked === "limit") && (
        <>
          {tagError && <Alert type="warning" title={t("y_tags")} />}
          {!examples && doc.senses.some((s) => s.examples.length > 0) && (
            <Alert type="info" title={t("y_noExamples")} />
          )}
          {warnings.length > 0 && (
            <details className="yuque-changes">
              <summary>
                {t("y_warning")} · {warnings.length}
              </summary>
              <ul>
                {warnings.map((row) => (
                  <Row key={row.key} row={row} reader={reader} />
                ))}
              </ul>
            </details>
          )}
          <div className="yuque-workspace" data-compare={!!sourceItem}>
            <nav aria-label={t("y_sections")}>
              {!!doc.senses.length && (
                <Segmented
                  value={sense ? "sense" : "panel"}
                  options={[
                    { value: "panel", label: t("y_panelView") },
                    { value: "sense", label: t("y_senseView") }
                  ]}
                  onChange={(v) =>
                    changeView(
                      v === "sense"
                        ? (restrict ?? doc.senses[0]?.number)
                        : undefined
                    )
                  }
                />
              )}
              {plans && (
                <div className="yuque-nav-title">
                  <Checkbox
                    checked={plans.selected.length === plans.available.length}
                    indeterminate={
                      plans.selected.length > 0 &&
                      plans.selected.length < plans.available.length
                    }
                    onChange={(e) =>
                      reader.exclude(e.target.checked ? [] : plans.available)
                    }
                  >
                    {t("y_allSections")}
                  </Checkbox>
                </div>
              )}
              {sense
                ? doc.senses.map((s) => (
                    <div
                      key={s.number}
                      className="yuque-nav-item"
                      data-active={s.number === sense}
                    >
                      <Button
                        type="text"
                        onClick={() => changeView(s.number)}
                        aria-pressed={s.number === sense}
                      >
                        {s.number + " · " + s.label}
                      </Button>
                    </div>
                  ))
                : plans?.available.map((key) => {
                    const name = editor(`entry_ai_${key}`);
                    const items = allRows.filter((row) => panelOf(row) === key);
                    const count = items.filter(review).length;
                    const total =
                      key === "senses" ? doc.senses.length : items.length;
                    return (
                      <div
                        key={key}
                        className="yuque-nav-item"
                        data-active={key === panel}
                      >
                        <Checkbox
                          aria-label={t("y_choose", { name })}
                          checked={plans.selected.includes(key)}
                          onChange={(e) =>
                            reader.exclude((prev) =>
                              e.target.checked
                                ? prev.filter((p) => p !== key)
                                : [...prev, key]
                            )
                          }
                        />
                        <Button
                          type="text"
                          aria-pressed={panel === key}
                          onClick={(e) => {
                            reader.setPanel(key);
                            e.currentTarget
                              .closest(".yuque-preview")
                              ?.scrollTo?.(0, 0);
                          }}
                        >
                          {name}
                        </Button>
                        <span className="yuque-total">
                          {count > 0 && (
                            <Tag color="warning">
                              {t("y_ready")} {count}
                            </Tag>
                          )}
                          {count !== total && total}
                        </span>
                      </div>
                    );
                  })}
              {!!plans?.unresolved && (
                <Button
                  type="link"
                  icon={<ArrowRight />}
                  onClick={() => advance()}
                >
                  {t("y_jump")} · {plans.unresolved}
                </Button>
              )}
            </nav>
            <div className="yuque-content" key={sense ?? panel}>
              <div className="yuque-toolbar">
                <Segmented
                  options={[
                    { value: "all", label: t("y_all") },
                    {
                      value: "pending",
                      label: t("y_ready") + " " + pending.length
                    },
                    { value: "edited", label: t("y_modified") },
                    { value: "ready", label: t("y_readyOnly") }
                  ]}
                  value={filter}
                  onChange={(v) =>
                    setView((prev) => ({
                      ...prev,
                      filter: v as typeof filter,
                      source: undefined
                    }))
                  }
                />
                {!sense && panel !== "groups" && panel !== "forms" && (
                  <Select
                    aria-label={t("y_allSenses")}
                    value={restrict ?? ""}
                    options={[
                      { value: "", label: t("y_allSenses") },
                      ...doc.senses.map((s) => ({
                        value: s.number,
                        label: s.number + " · " + s.label
                      }))
                    ]}
                    onChange={(v: string) =>
                      setView((prev) => ({
                        ...prev,
                        restrict: v,
                        source: undefined
                      }))
                    }
                  />
                )}
                <Checkbox
                  checked={view.auto}
                  onChange={(e) =>
                    setView((prev) => ({ ...prev, auto: e.target.checked }))
                  }
                >
                  {t("y_auto")}
                </Checkbox>
              </div>
              <div className="yuque-toolbar">
                <div>
                  <h2>
                    {sense
                      ? doc.senses.find((s) => s.number === sense)?.label
                      : panel && editor(`entry_ai_${panel}`)}
                  </h2>
                  <span className="yuque-secondary">
                    {t("y_add")}{" "}
                    {rows.filter((r) => r.content && r.status === "add").length}{" "}
                    · {t("y_same")}{" "}
                    {
                      rows.filter((r) => r.content && r.status === "same")
                        .length
                    }
                  </span>
                </div>
                {!sense && panel === "equivalents" && scores > 0 && (
                  <Tag>{t("y_scores", { count: scores })}</Tag>
                )}
              </div>
              {linked > 0 && !sense && (
                <Alert type="info" title={t("y_linked", { count: linked })} />
              )}
              {plans?.single?.reason && (
                <Alert type="warning" title={plans.single.reason} />
              )}
              {plans?.bulk.reason &&
                plans.bulk.reason !== plans.single?.reason && (
                  <Alert type="warning" title={plans.bulk.reason} />
                )}
              {rows.length > 0 && rows.every((r) => r.status === "same") && (
                <Tag color="success">{t("y_done")}</Tag>
              )}
              {!plan.changed && !pending.length && (
                <Alert type="info" title={t("y_nochange")} />
              )}
              {!!pending.length && (
                <div className="yuque-review">
                  <span>
                    {nextSteps || t("y_review") + " · " + pending.length}
                  </span>
                  {!!missing.length && (
                    <Button
                      disabled={!plans?.selected.includes("examples")}
                      onClick={() => startBatch(missing)}
                    >
                      {t("y_batch")} · {missing.length}
                    </Button>
                  )}
                </div>
              )}
              {!visible.length && (
                <Button onClick={() => changeView(sense)}>
                  {t("y_clear")}
                </Button>
              )}
              {groups.map((group) => {
                const items = group.items.filter(
                  (r) =>
                    !(
                      r.field === "senses" &&
                      r.number &&
                      pairedSenses.has(r.number)
                    )
                );
                if (!items.length) return null;
                const unrated = items.filter((r) => missing.includes(r));
                const selectable = items.filter(
                  (r) => r.itemKey && r.status !== "same"
                );
                const selected = selectable.filter(
                  (r) => !choices["omit:" + r.itemKey]
                ).length;
                return (
                  <Card
                    size="small"
                    className="yuque-changes"
                    key={group.key}
                    title={
                      group.label ? (
                        <Space>
                          {!!selectable.length && (
                            <Checkbox
                              aria-label={t("y_choose", { name: group.label })}
                              checked={selected === selectable.length}
                              indeterminate={
                                selected > 0 && selected < selectable.length
                              }
                              onChange={(e) => {
                                const checked = e.target.checked;
                                decide((prev) => ({
                                  ...prev,
                                  ...Object.fromEntries(
                                    selectable.map((r) => [
                                      "omit:" + r.itemKey,
                                      checked ? "" : "skip"
                                    ])
                                  )
                                }));
                              }}
                            />
                          )}
                          <h2>{group.label}</h2>
                          <span className="yuque-secondary">
                            {t("y_items", { count: items.length })}
                          </span>
                        </Space>
                      ) : undefined
                    }
                    extra={
                      unrated.length > 0 && unrated.length < missing.length ? (
                        <Button
                          type="link"
                          disabled={!plans?.selected.includes("examples")}
                          onClick={() => startBatch(unrated)}
                        >
                          {t("y_groupBatch")}
                        </Button>
                      ) : undefined
                    }
                  >
                    <ul>
                      {items.map((row) => (
                        <Row
                          key={row.key}
                          reader={reader}
                          row={row}
                          edit={edit}
                          advance={advance}
                          sense={
                            row.choice === "sub" && row.number
                              ? pairedSenses.get(row.number)
                              : undefined
                          }
                        />
                      ))}
                    </ul>
                  </Card>
                );
              })}
            </div>
            {sourceItem && (
              <aside className="yuque-side">
                <div className="yuque-summary">
                  <h2>{t("y_side")}</h2>
                  <Button
                    type="text"
                    aria-label={editor("cancel")}
                    icon={<X />}
                    onClick={() =>
                      setView((prev) => ({ ...prev, source: undefined }))
                    }
                  />
                </div>
                <div className="yuque-secondary">{sourceItem.source.path}</div>
                {link.file ? (
                  <span>
                    {sourceItem.source.row
                      ? t("y_line", { n: sourceItem.source.row })
                      : doc.title}
                  </span>
                ) : (
                  <a
                    href={sourceLink(link.url, sourceItem.source.anchor)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {sourceItem.source.row
                      ? t("y_line", { n: sourceItem.source.row })
                      : t("y_open")}
                  </a>
                )}
                <div className="yuque-quote">
                  {sourceItem.content?.kind === "forms"
                    ? sourceItem.content.value
                        .map((f) => f.source.cells?.join("　"))
                        .join("\n")
                    : sourceItem.source.cells?.join("\n")}
                </div>
                <h3>
                  {t(
                    link.youdao
                      ? "y_youdaoPreview"
                      : link.file
                        ? "y_officePreview"
                        : "y_preview"
                  )}
                </h3>
                <Candidate row={sourceItem} />
                {canEdit(sourceItem, reader) && (
                  <Button onClick={() => edit(sourceItem)}>
                    {t("y_edit")}
                  </Button>
                )}
                <div className="yuque-summary">
                  {[-1, 1].map((delta) => {
                    const next =
                      visible[
                        visible.findIndex((r) => r.key === view.source) + delta
                      ];
                    return (
                      <Button
                        key={delta}
                        aria-label={delta < 0 ? "←" : "→"}
                        icon={delta < 0 ? <ChevronLeft /> : <ChevronRight />}
                        disabled={!next}
                        onClick={() => {
                          if (next) {
                            setView((prev) => ({ ...prev, source: next.key }));
                            focus(next);
                          }
                        }}
                      />
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        </>
      )}
      {editing && (
        <EditCandidate
          reader={reader}
          row={editing}
          close={() => edit(undefined)}
        />
      )}
      {!!batch.length && (
        <Modal
          open
          title={t("y_batch")}
          okText={t("y_updateGrades", { count: batch.length })}
          cancelText={editor("cancel")}
          onCancel={() => setBatch([])}
          okButtonProps={{ disabled: !grade }}
          onOk={() => {
            decide((prev) => ({
              ...prev,
              ...Object.fromEntries(
                batch
                  .filter((r) => !prev[r.key] && !prev["omit:" + r.itemKey])
                  .map((r) => [r.key, grade])
              )
            }));
            setBatch([]);
          }}
        >
          <div className="yuque-edit">
            <span>{t("y_batchHelp", { count: batch.length })}</span>
            <Select
              aria-label={t("y_exampleLevel")}
              value={grade}
              options={[
                { value: "", label: t("y_exampleLevel") },
                ...exampleLevels.map((v) => ({ value: v, label: v })),
                { value: "skip", label: t("y_noGrade") }
              ]}
              onChange={setGrade}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
