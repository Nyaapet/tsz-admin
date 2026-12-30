import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Card,
  Space,
  Tag,
  Alert,
  PageHeader
} from "@tsz/ui/admin/display";
import { Checkbox, Input, Select } from "@tsz/ui/admin/forms";
import { Modal, pendingModalProps } from "@tsz/ui/admin/overlays";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { recognition, usePermission, useAuthStore } from "@/lib/auth";
import type {
  RecognitionItem,
  RecognitionBatch,
  RecognitionReview,
  RecognitionDecision
} from "@tsz/types";
import { usePracticeText } from "./i18n";
import {
  didAdvance,
  canStage,
  stagedFor,
  canRunScope,
  previousPage
} from "./review";
import { categoryName } from "./categories";
import { RecognitionEditor } from "./Editor";
import "./practice.css";

const statuses = [
  "review",
  "approved",
  "failed",
  "queued",
  "running",
  "stale",
  "rejected",
  "withdrawn",
  "replaced"
] as const;
const levels = ["Pre-A1", "A1", "A2", "B1", "B2", "C1", "C2"];
function message(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}
export function RecognitionPage() {
  const id = useAuthStore((x) => x.profile?.id);
  return <ReviewWorkspace key={id} user={id} />;
}
function ReviewWorkspace({ user }: { user?: string }) {
  const { t, i18n } = usePracticeText();
  const canEdit = usePermission("words.edit");
  const [params, setParams] = useSearchParams();
  const entry = params.get("entry") || undefined;
  const qc = useQueryClient();
  const [level, setLevel] = useState<string[]>([]);
  const [filter, setFilter] = useState<string>();
  const [created, setCreated] = useState<{ entry?: string; id: string }>();
  const [batchId, setBatchId] = useState<string>();
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [status, setStatus] = useState<string>();
  const [page, setPage] = useState(1);
  const [ai, setAi] = useState(false);
  const [fillGaps, setFillGaps] = useState(true);
  const gapOnly = !entry && fillGaps;
  const [grammar, setGrammar] = useState(false);
  const grammarOnly = grammar && gapOnly && ai;
  const [limit, setLimit] = useState("20");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<RecognitionItem>();
  const [staged, setStaged] = useState<RecognitionDecision[]>([]);
  const [confirming, setConfirming] = useState(false);
  const stop = useRef(false);
  const mounted = useRef(true);
  const running = useRef(false);
  const creation = useRef<{ scope: string; request: string } | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stop.current = true;
    };
  }, []);
  const key = ["recognition", user];
  const overview = useQuery({
    queryKey: [...key, "overview"],
    queryFn: () => recognition.overview(),
    retry: false
  });
  const query = {
    batch_id: batchId,
    entry_id: entry,
    q: applied,
    page,
    status,
    level: filter
  };
  const queue = useQuery({
    queryKey: [...key, "list", query],
    queryFn: () => recognition.items(query),
    retry: false
  });
  const batches = (overview.data?.batches ?? []).filter((b) =>
    canRunScope(entry, b.id, created)
  );
  useEffect(() => {
    if (
      queue.isSuccess &&
      !queue.isFetching &&
      page > 1 &&
      queue.data.items.length === 0
    ) {
      setPage(previousPage(page, queue.data.items.length));
    }
  }, [queue.isSuccess, queue.isFetching, queue.data, page]);
  const batch = batches.find((b) => b.id === batchId);
  const grouping = !!batch && batch.group_ready < batch.group_total;
  async function reload() {
    await qc.invalidateQueries({ queryKey: key });
  }
  function progress(next: RecognitionBatch) {
    qc.setQueryData([...key, "overview"], (data: typeof overview.data) =>
      data
        ? {
            ...data,
            batches: [next, ...data.batches.filter((x) => x.id !== next.id)]
          }
        : data
    );
  }
  async function process(label: string, task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    stop.current = false;
    setBusy(label);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e, t("error")));
    } finally {
      running.current = false;
      if (mounted.current) {
        setBusy("");
        await reload();
      }
    }
  }
  function scan() {
    return process("index", async () => {
      while (!stop.current) {
        const next = await recognition.index();
        qc.setQueryData([...key, "overview"], (data: typeof overview.data) =>
          data ? { ...data, remaining: next.remaining } : data
        );
        if (!next.remaining || !next.indexed) break;
      }
    });
  }
  async function drain(initial: RecognitionBatch) {
    let current = initial;
    progress(current);
    while (
      !stop.current &&
      !current.paused &&
      (current.queued > 0 || current.running > 0)
    ) {
      const next = await recognition.step(current.id);
      progress(next);
      if (
        next.use_ai &&
        next.paused &&
        (next.failed > current.failed ||
          next.group_failed > current.group_failed)
      ) {
        setError(t("stopped"));
        break;
      }
      if (!didAdvance(current, next)) break;
      current = next;
    }
    if (
      stop.current &&
      mounted.current &&
      (current.queued > 0 || current.running > 0)
    )
      progress(await recognition.control(current.id, "pause"));
  }
  function start() {
    return process("batch", async () => {
      const scope = JSON.stringify([
        entry,
        level,
        limit,
        ai,
        gapOnly,
        grammarOnly
      ]);
      if (creation.current?.scope !== scope)
        creation.current = { scope, request: crypto.randomUUID() };
      const batch = await recognition.create({
        request_id: creation.current.request,
        entry_id: entry,
        gap_only: gapOnly,
        grammar_only: grammarOnly,
        levels: level.length ? level : undefined,
        limit: Number(limit),
        use_ai: ai
      });
      creation.current = null;
      setPage(1);
      setStatus(undefined);
      setFilter(undefined);
      setApplied("");
      setSearch("");
      setCreated({ entry, id: batch.id });
      setBatchId(batch.id);
      await drain(batch);
    });
  }
  function control(id: string, action: "pause" | "resume" | "retry") {
    if (!canRunScope(entry, id, created)) return;
    if (running.current) {
      stop.current = true;
      return;
    }
    return process("batch", async () => {
      const next = await recognition.control(id, action);
      if (action === "pause") progress(next);
      else await drain(next);
    });
  }
  const decision = useMutation({
    mutationFn: (input: RecognitionReview) => recognition.review(input),
    onSuccess: async (_, input) => {
      setEditor(undefined);
      setConfirming(false);
      setStaged((xs) =>
        xs.filter((x) => !input.items.some((y) => y.item_id === x.item_id))
      );
      await reload();
    }
  });
  const options = levels.map((value) => ({ value, label: value }));
  const submitError = decision.error ? message(decision.error, t("error")) : "";
  const selected = new Set(staged.map((x) => x.item_id));
  const queueStatus = (value: string) => {
    const item = statuses.find((x) => x === value);
    return item ? t(item) : value;
  };
  const items = queue.data?.items ?? [];
  return (
    <div className="admin-list-page rc-page">
      <PageHeader
        title={t("title")}
        actions={
          <Space>
            <Button disabled={!!busy} onClick={() => void reload()}>
              {t("refresh")}
            </Button>
            {canEdit && (
              <Button
                type="primary"
                disabled={!!busy}
                onClick={() => void scan()}
              >
                {busy === "index" ? t("running") : t("scan")} ·{" "}
                {overview.data?.remaining ?? "—"}
              </Button>
            )}
          </Space>
        }
      />
      {(error || overview.isError || queue.isError) && (
        <Alert
          type="error"
          title={error || message(overview.error ?? queue.error, t("error"))}
        />
      )}
      {entry && (
        <div className="rc-row">
          <span>
            {t("onlyEntry")} · {t("refreshEntry")}
          </span>
          <Button
            disabled={!!busy}
            onClick={() => {
              setParams({});
              setPage(1);
              setBatchId(undefined);
            }}
          >
            {t("removeScope")}
          </Button>
        </div>
      )}
      <Card loading={overview.isPending}>
        <div className="rc-summary">
          {levels.map((l) => {
            const r = overview.data?.levels.find((x) => x.level === l);
            return (
              <button
                key={l}
                type="button"
                disabled={!!busy}
                aria-pressed={filter === l}
                onClick={() => {
                  setPage(1);
                  setFilter(filter === l ? undefined : l);
                  setLevel(filter === l ? [] : [l]);
                  setBatchId(undefined);
                }}
              >
                <b>{l}</b>
                <span>
                  {r?.ready ?? 0} / {r?.words ?? 0}
                </span>
                <small>
                  {t("ready")} / {t("total")}
                </small>
                <small>
                  {t("meanings")} {r?.meanings ?? 0}
                </small>
                {!!r?.conflicts && (
                  <small>
                    {t("conflicts")} {r.conflicts}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      </Card>
      {canEdit && (
        <Card title={t("batchTitle")}>
          <div className="rc-controls">
            <Space wrap>
              <Select<string[]>
                mode="multiple"
                maxTagCount={3}
                aria-label={t("level")}
                placeholder={t("all")}
                allowClear
                options={options}
                value={level}
                onChange={(v) => setLevel(v || [])}
              />
              <label className="rc-limit">
                {t("limit")}{" "}
                <Input
                  aria-label={t("limit")}
                  type="number"
                  min={1}
                  max={1500}
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                />
              </label>
              {!entry && (
                <Checkbox
                  checked={fillGaps}
                  disabled={!!busy}
                  onChange={(e) => setFillGaps(e.target.checked)}
                >
                  {t("onlyGaps")}
                </Checkbox>
              )}
              <Checkbox
                checked={ai}
                disabled={!!busy || !overview.data?.ai_available}
                onChange={(e) => setAi(e.target.checked)}
              >
                {t("ai")}
              </Checkbox>
              {gapOnly && ai && (
                <Checkbox
                  checked={grammarOnly}
                  disabled={!!busy}
                  onChange={(e) => setGrammar(e.target.checked)}
                >
                  {t("functionWords")}
                </Checkbox>
              )}
              <Button
                type="primary"
                disabled={
                  !!busy ||
                  !Number.isInteger(Number(limit)) ||
                  Number(limit) < 1 ||
                  Number(limit) > 1500 ||
                  !!overview.data?.remaining ||
                  !overview.data
                }
                onClick={() => void start()}
              >
                {t("start")}
              </Button>
              {busy === "index" && (
                <Button
                  onClick={() => {
                    stop.current = true;
                  }}
                >
                  {t("pause")}
                </Button>
              )}
            </Space>
            {gapOnly && !grammarOnly && <small>{t("gapHint")}</small>}
            <small>
              {grammarOnly
                ? t("functionHint")
                : ai
                  ? t("aiNotice")
                  : t("ruleNotice")}
            </small>
          </div>
        </Card>
      )}
      <Card title={t("queue")}>
        <div className="rc-controls">
          <Space wrap>
            <Select<string>
              aria-label={t("batches")}
              placeholder={t("allBatches")}
              allowClear
              disabled={!!busy}
              value={batchId}
              onChange={(v) => {
                setBatchId(v || undefined);
                setPage(1);
              }}
              options={batches.map((b) => ({
                value: b.id,
                label: [
                  b.level || t("all"),
                  b.use_ai ? "AI" : t("rule"),
                  new Date(b.created_at).toLocaleString(),
                  b.total
                ].join(" · ")
              }))}
            />
            <Select<string>
              aria-label={t("status")}
              allowClear
              placeholder={t("allStatus")}
              options={statuses.map((value) => ({ value, label: t(value) }))}
              value={status}
              onChange={(v) => {
                setPage(1);
                setStatus(v || undefined);
              }}
            />
            <Input
              aria-label={t("search")}
              placeholder={t("search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onPressEnter={() => {
                setPage(1);
                setApplied(search.trim());
              }}
            />
            <Button
              onClick={() => {
                setPage(1);
                setApplied(search.trim());
              }}
            >
              {t("find")}
            </Button>
          </Space>
          {busy === "batch" && (
            <Button
              onClick={() => {
                stop.current = true;
              }}
            >
              {t("pause")}
            </Button>
          )}
          {batch && (
            <div className="rc-run">
              {batch.use_ai && (
                <div className="rc-row">
                  <span>
                    {t("preparing")} {batch.prepared} / {batch.total}
                  </span>
                  <Tag>{batch.pool_ready ? t("frozen") : t("waiting")}</Tag>
                  {batch.gap_only && (
                    <span>
                      {t("grouping")} {batch.group_ready} / {batch.group_total}
                    </span>
                  )}
                  {batch.group_failed > 0 && (
                    <Tag>
                      {t("groupError")} {batch.group_failed}
                    </Tag>
                  )}
                </div>
              )}
              <div className="rc-row">
                <Space wrap>
                  <strong>
                    {batch.paused
                      ? t("paused")
                      : busy === "batch"
                        ? t("running")
                        : t("batches")}
                  </strong>
                  <span>
                    {t("assembled")}{" "}
                    {batch.total - batch.queued - batch.running} / {batch.total}
                  </span>
                  <span>
                    {t("review")} {batch.review}
                  </span>
                  <span>
                    {t("failed")} {batch.failed}
                  </span>
                  <span>
                    {t("stale")} {batch.stale}
                  </span>
                </Space>
                {canEdit && (
                  <Space>
                    {!busy && batch.queued + batch.running > 0 && (
                      <Button onClick={() => void control(batch.id, "resume")}>
                        {t("resume")}
                      </Button>
                    )}
                    {!busy && (batch.failed > 0 || batch.group_failed > 0) && (
                      <Button onClick={() => void control(batch.id, "retry")}>
                        {t("retry")}
                      </Button>
                    )}
                  </Space>
                )}
              </div>
              <progress
                value={
                  batch.use_ai && !batch.pool_ready
                    ? batch.prepared
                    : grouping
                      ? batch.group_ready
                      : batch.total - batch.queued - batch.running
                }
                max={grouping ? batch.group_total : batch.total || 1}
                aria-label={t(
                  batch.use_ai && !batch.pool_ready
                    ? "preparing"
                    : grouping
                      ? "grouping"
                      : "assembled"
                )}
              />
            </div>
          )}
          {staged.length > 0 && (
            <Space>
              <Button
                type="primary"
                disabled={decision.isPending}
                onClick={() => {
                  decision.reset();
                  setConfirming(true);
                }}
              >
                {t("bulk")} ({staged.length})
              </Button>
              <Button onClick={() => setStaged([])}>{t("clear")}</Button>
            </Space>
          )}
          <AdminTable<RecognitionItem>
            tableId="recognition"
            rowKey="id"
            loading={queue.isFetching}
            dataSource={items}
            scroll={{ x: 830 }}
            locale={{
              emptyText: (
                <TableEmptyState
                  message={overview.data?.remaining ? t("scan") : t("empty")}
                />
              )
            }}
            pagination={{
              current: page,
              pageSize: 20,
              total: queue.data?.total ?? 0,
              onChange: setPage,
              showSizeChanger: false
            }}
            columns={[
              {
                title: t("heading"),
                width: 194,
                render: (_, i) => (
                  <div className="rc-stack">
                    <b className="rc-word">
                      {i.source.word || i.source.british_word || "—"}
                    </b>
                    <span>
                      {i.draft?.short_definition ||
                        i.source.default_label ||
                        "—"}
                    </span>
                  </div>
                )
              },
              {
                title: t("level"),
                width: 100,
                render: (_, i) => (
                  <div className="rc-stack">
                    <span>{i.source.level}</span>
                    <small>{i.source.pos}</small>
                  </div>
                )
              },
              {
                title: t("cat"),
                width: 148,
                render: (_, i) =>
                  i.draft?.category
                    ? categoryName(i.draft.category, i18n.language)
                    : t("suggest")
              },
              {
                title: t("example"),
                render: (_, i) => (
                  <span lang="en">
                    {i.draft?.us_sentence || i.source.examples[0]?.text || "—"}
                  </span>
                )
              },
              {
                title: t("status"),
                width: 145,
                render: (_, i) => (
                  <div className="rc-stack">
                    <Tag>{i.stale ? t("stale") : queueStatus(i.status)}</Tag>
                    {!!i.issues.length && (
                      <small>
                        {t("warn")} · {i.issues.length}
                      </small>
                    )}
                  </div>
                )
              },
              {
                title: t("detail"),
                width: 125,
                render: (_, i) => (
                  <Button
                    type="link"
                    disabled={decision.isPending}
                    onClick={() => {
                      decision.reset();
                      setEditor(i);
                    }}
                  >
                    {selected.has(i.id) ? t("staged") : t("detail")}
                  </Button>
                )
              }
            ]}
          />
        </div>
      </Card>
      {editor && (
        <RecognitionEditor
          item={editor}
          staged={stagedFor(staged, editor)}
          canStage={canStage(staged, editor.id)}
          key={editor.id}
          categories={overview.data?.categories ?? []}
          busy={decision.isPending}
          error={submitError}
          close={() => setEditor(undefined)}
          submit={(action, record, note) => {
            if (action === "stage") {
              if (!canStage(staged, record.item_id)) return;
              setStaged((xs) => [
                ...xs.filter((x) => x.item_id !== record.item_id),
                record
              ]);
              setEditor(undefined);
              return;
            }
            decision.mutate({
              request_id: crypto.randomUUID(),
              items: [record],
              action,
              note
            });
          }}
        />
      )}
      <Modal
        open={confirming}
        title={t("confirm")}
        okText={t("approve")}
        cancelText={t("cancel")}
        {...pendingModalProps(decision.isPending)}
        confirmLoading={decision.isPending}
        onCancel={() => {
          if (!decision.isPending) setConfirming(false);
        }}
        onOk={() =>
          decision.mutate({
            request_id: crypto.randomUUID(),
            action: "approve",
            items: staged
          })
        }
      >
        <p>{t("caution")}</p>
        {staged.map((x) => (
          <div className="rc-row" key={x.item_id}>
            <span>
              {x.draft?.us_sentence} · {x.draft?.short_definition}
              {x.draft && x.draft.us_sentence !== x.draft.gb_sentence && (
                <small> · {x.draft.gb_sentence}</small>
              )}
              <small>
                {" "}
                ·{" "}
                {x.draft?.distractors
                  .map((peer) => peer.definition)
                  .join(" / ")}
              </small>
            </span>
            <Button
              disabled={decision.isPending}
              size="small"
              onClick={() => {
                if (staged.length === 1) setConfirming(false);
                setStaged(staged.filter((v) => v !== x));
              }}
            >
              {t("remove")}
            </Button>
          </div>
        ))}
        {submitError && <Alert type="error" title={submitError} />}
      </Modal>
    </div>
  );
}
