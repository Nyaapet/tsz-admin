import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "@tsz/api-client";
import type { DictationBatch, DictationBatchState } from "@tsz/types";
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  Flex,
  PageHeader,
  Result,
  Space,
  Tag,
  Typography,
  RetryAlert
} from "@tsz/ui/admin/display";
import { FilePicker } from "@tsz/ui/admin/controls";
import { InputNumber } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { api, useAuthStore, useIsSuperAdmin } from "@/lib/auth";
import { CandidateFileError, parseCandidates } from "./dictation-candidates";
import { DictationItems } from "./DictationItems";
import { DictationBulkApproval } from "./DictationBulkApproval";
import { useVoiceTranslation } from "./i18n";
import "./voice-library.css";
import "./dictation-batches.css";

const colors = {
  draft: "warning",
  checking: "processing",
  ready: "warning",
  generating: "processing",
  review: "warning",
  publishing: "processing",
  importing: "processing",
  completed: "success",
  paused: "warning",
  revoked: "default",
  expired: "warning",
  blocked: "error"
} satisfies Record<DictationBatchState, string>;
const running = (state: DictationBatchState) =>
  ["generating", "review", "publishing", "importing"].includes(state);
const active = (batch: DictationBatch) =>
  running(batch.state) || batch.state === "checking";
const queryKey = (account: string, id?: string) => [
  "admin-dictation-batches",
  account,
  id
];
const estimates = (characters: number) =>
  ((characters * 15) / 1_000_000).toFixed(2);

function BatchStatus({ state }: { state: DictationBatchState }) {
  const { t } = useVoiceTranslation();
  return <Tag color={colors[state]}>{t(`dictation_${state}`)}</Tag>;
}

function BatchHeader({ children }: { children: React.ReactNode }) {
  const { t } = useVoiceTranslation();
  return (
    <PageHeader
      title={t("dictation_title")}
      breadcrumb={<Breadcrumb items={[{ title: t("dubbing_centre") }]} />}
      actions={<Space wrap>{children}</Space>}
    />
  );
}

function denied(error: unknown) {
  return error instanceof HttpError && [401, 403].includes(error.status);
}

function ReadError({
  error,
  retry,
  detail = false
}: {
  error: Error;
  retry: () => void;
  detail?: boolean;
}) {
  const { t } = useVoiceTranslation();
  const missing =
    error instanceof HttpError && [404, 405, 501].includes(error.status);
  return (
    <RetryAlert
      title={t(
        detail && error instanceof HttpError && error.status === 404
          ? "dictation_not_found"
          : missing
            ? "dictation_missing"
            : "dictation_read_error"
      )}
      retryLabel={t("try_again")}
      onRetry={retry}
    />
  );
}

function BatchList({ account }: { account: string }) {
  const { t, i18n } = useVoiceTranslation();
  const [, navigate] = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const list = useQuery({
    queryKey: queryKey(account),
    queryFn: ({ signal }) => api.dictationBatches.list({ signal }),
    retry: false,
    refetchInterval: (q) =>
      !denied(q.state.error) && q.state.data?.some(active) ? 5000 : false
  });
  const create = useMutation({
    gcTime: 0,
    mutationFn: async ({
      file,
      request_id
    }: {
      file: File;
      request_id: string;
    }) => {
      const payload = { request_id, items: parseCandidates(await file.text()) };
      // 网关限制请求体大小，原文件大小不等于去掉历史字段、补上键名后的 UTF-8 字节数。
      if (
        new TextEncoder().encode(JSON.stringify(payload)).byteLength >
        1024 * 1024
      )
        throw new CandidateFileError();
      if (
        useAuthStore.getState().profile?.id !== account ||
        useAuthStore.getState().profile?.role !== "super_admin"
      )
        throw new Error();
      return api.dictationBatches.create(payload);
    }
  });
  if (denied(list.error) || denied(create.error))
    return (
      <Result
        status="403"
        title={t("dictation_denied")}
        extra={
          <Button
            onClick={() => {
              void list.refetch().then((result) => {
                if (result.isSuccess) create.reset();
              });
            }}
          >
            {t("try_again")}
          </Button>
        }
      />
    );
  function submit(file: File, request_id: string) {
    create.mutate(
      { file, request_id },
      { onSuccess: (batch) => navigate({ batch: batch.id }) }
    );
  }
  return (
    <>
      <BatchHeader>
        <Button loading={list.isFetching} onClick={() => void list.refetch()}>
          {t("dictation_refresh")}
        </Button>
        {list.isSuccess && (
          <DictationBulkApproval
            account={account}
            key={account}
            onApproved={() => void list.refetch()}
          />
        )}
        <FilePicker
          ref={input}
          accept=".csv,text/csv"
          aria-label={t("dictation_import")}
          disabled={!list.isSuccess || create.isPending}
          onFiles={([file]) => {
            if (file) submit(file, crypto.randomUUID());
          }}
        />
        <Button
          type="primary"
          loading={create.isPending}
          disabled={!list.isSuccess}
          onClick={() => input.current?.click()}
        >
          {t("dictation_import")}
        </Button>
      </BatchHeader>
      {list.isError && (
        <ReadError error={list.error} retry={() => void list.refetch()} />
      )}
      {create.isError && (
        <Alert
          type="error"
          title={
            create.error instanceof CandidateFileError
              ? create.error.row
                ? t("dictation_invalid", { row: create.error.row })
                : t("dictation_oversize")
              : t("dictation_write_error")
          }
          action={
            <Button
              disabled={!list.isSuccess}
              onClick={() =>
                create.error instanceof CandidateFileError
                  ? input.current?.click()
                  : submit(create.variables.file, create.variables.request_id)
              }
            >
              {t("try_again")}
            </Button>
          }
        />
      )}
      {(list.isPending || list.data) && (
        <Card loading={list.isPending}>
          <AdminTable<DictationBatch>
            rowKey="id"
            tableId="dictation-batches"
            dataSource={list.data}
            scroll={{ x: 900 }}
            locale={{
              emptyText: <TableEmptyState message={t("dictation_empty")} />
            }}
            columns={[
              {
                key: "created",
                title: t("dictation_created"),
                width: 220,
                render: (_, b) =>
                  new Date(b.created_at).toLocaleString(i18n.language)
              },
              {
                key: "batch",
                title: t("dictation_id"),
                width: 330,
                render: (_, b) => (
                  <>
                    {t("dictation_scope", {
                      total: b.total,
                      sentences: b.sentence_count,
                      entries: b.entry_count
                    })}
                    <br />
                    <Typography.Text type="secondary">{b.id}</Typography.Text>
                  </>
                )
              },
              {
                key: "state",
                title: t("dictation_status"),
                width: 120,
                render: (_, b) => <BatchStatus state={b.state} />
              },
              {
                key: "chars",
                title: t("dictation_chars"),
                width: 140,
                dataIndex: "quoted_characters"
              },
              {
                key: "open",
                title: t("actions"),
                width: 140,
                render: (_, b) => (
                  <Button
                    type="link"
                    size="small"
                    disabled={create.isPending}
                    onClick={() => navigate({ batch: b.id })}
                  >
                    {t("dictation_open")}
                  </Button>
                )
              }
            ]}
          />
        </Card>
      )}
    </>
  );
}

function download(batch: DictationBatch) {
  const link = document.createElement("a");
  link.download = `dictation-${batch.id}.json`;
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(batch, null, 2)], { type: "application/json" })
  );
  link.click();
  window.setTimeout(URL.revokeObjectURL.bind(URL, link.href), 1000);
}

function BatchApproval({
  batch,
  onApprove,
  failed,
  disabled,
  busy,
  close
}: {
  batch: DictationBatch;
  onApprove: (limit: number) => void;
  failed: boolean;
  disabled: boolean;
  busy: boolean;
  close: () => void;
}) {
  const { t } = useVoiceTranslation();
  const minimum = Math.max(1, batch.quoted_characters, batch.spent_characters);
  const [limit, setLimit] = useState<number | null>(
    Math.max(
      minimum,
      batch.max_characters,
      Math.ceil((batch.quoted_characters * 11) / 10)
    )
  );
  const valid =
    limit !== null &&
    Number.isSafeInteger(limit) &&
    limit >= minimum &&
    limit <= 100_000_000;
  const expired = batch.state === "expired";
  return (
    <Modal
      open
      width="min(640px, calc(100vw - 32px))"
      title={t(expired ? "dictation_reapprove" : "dictation_approve")}
      onCancel={() => {
        if (!busy) close();
      }}
      onOk={() => {
        if (!busy && !disabled && valid) onApprove(limit);
      }}
      confirmLoading={busy}
      okButtonProps={{ disabled: disabled || !valid }}
      okText={t(expired ? "dictation_renew" : "dictation_confirm")}
      cancelText={t("cancel")}
    >
      <Flex vertical gap={12}>
        <strong>
          {t("dictation_scope", {
            total: batch.total,
            sentences: batch.sentence_count,
            entries: batch.entry_count
          })}
        </strong>
        <Alert type="warning" title={t("dictation_effect")} />
        {failed && <Alert type="error" title={t("dictation_write_error")} />}
        <span>
          {t("dictation_quote", {
            count: batch.quoted_characters,
            usd: estimates(batch.quoted_characters)
          })}
        </span>
        <Space wrap>
          <label htmlFor="character-cap">{t("dictation_cap")}</label>
          <InputNumber
            id="character-cap"
            value={limit}
            disabled={busy}
            onChange={(v) => setLimit(v === null ? null : Number(v))}
            status={valid ? "" : "error"}
          />
          {valid ? (
            <strong>
              {t("dictation_cap_cost", { usd: estimates(limit) })}
            </strong>
          ) : (
            <Typography.Text type="danger">
              {t("dictation_min", { count: minimum })}
            </Typography.Text>
          )}
        </Space>
        <Typography.Text type="secondary">
          {t("dictation_rate")}
        </Typography.Text>
      </Flex>
    </Modal>
  );
}

function BatchDetail({ account, id }: { account: string; id: string }) {
  const { t, i18n } = useVoiceTranslation();
  const [, navigate] = useSearchParams();
  const client = useQueryClient();
  const key = queryKey(account, id);
  const [dialog, setDialog] = useState<"revoke" | { manifest: string }>();
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api.dictationBatches.get(id, { signal }),
    retry: false,
    refetchInterval: ({ state }) => {
      if (denied(state.error) || !state.data || !active(state.data))
        return false;
      return state.data.state === "review" ? 15000 : 3000;
    }
  });
  const mutation = useMutation({
    // 审核返回完整批次，详情缓存只保留最新状态。
    gcTime: 0,
    mutationFn: (request: () => Promise<DictationBatch>) => request()
  });
  if (denied(query.error) || denied(mutation.error))
    return (
      <Result
        status="403"
        title={t("dictation_denied")}
        extra={
          <Button
            onClick={() => {
              void query.refetch().then((result) => {
                if (result.isSuccess) mutation.reset();
              });
            }}
          >
            {t("try_again")}
          </Button>
        }
      />
    );
  const batch = query.data;
  const busy =
    mutation.isPending ||
    query.isError ||
    (mutation.isError && query.isFetching);
  function submit(
    request: () => Promise<DictationBatch>,
    onSuccess?: () => void
  ) {
    if (busy) return;
    mutation.mutate(request, {
      onSuccess: (updated) => {
        void client.cancelQueries({ queryKey: key });
        client.setQueryData(key, updated);
        void client.invalidateQueries({ queryKey: queryKey(account) });
        setDialog(undefined);
        onSuccess?.();
      },
      onError: () => {
        if (dialog === "revoke") setDialog(undefined);
        void query.refetch();
      }
    });
  }
  const canApprove =
    (batch?.state === "ready" || batch?.state === "expired") &&
    !!batch.manifest_hash;
  return (
    <>
      <BatchHeader>
        <Button onClick={() => navigate({})} disabled={mutation.isPending}>
          {t("dictation_back")}
        </Button>
        <Button loading={query.isFetching} onClick={() => void query.refetch()}>
          {t("dictation_refresh")}
        </Button>
        {batch && (
          <>
            <Button onClick={() => download(batch)}>
              {t("dictation_download")}
            </Button>
            {!["completed", "revoked"].includes(batch.state) && (
              <Button
                danger
                disabled={busy}
                onClick={() => setDialog("revoke")}
              >
                {t("dictation_revoke")}
              </Button>
            )}
            {running(batch.state) && (
              <Button
                disabled={busy}
                onClick={() => submit(() => api.dictationBatches.pause(id))}
              >
                {t("dictation_pause")}
              </Button>
            )}
            {batch.state === "paused" && (
              <Button
                type="primary"
                disabled={busy}
                onClick={() => submit(() => api.dictationBatches.resume(id))}
              >
                {t("dictation_resume")}
              </Button>
            )}
            {["draft", "blocked"].includes(batch.state) &&
              !batch.expires_at &&
              !batch.max_characters && (
                <Button
                  type="primary"
                  disabled={busy}
                  onClick={() =>
                    submit(() => api.dictationBatches.preflight(id))
                  }
                >
                  {t("dictation_preflight")}
                </Button>
              )}
            {canApprove && (
              <Button
                type="primary"
                disabled={busy}
                onClick={() => {
                  mutation.reset();
                  setDialog({ manifest: batch.manifest_hash! });
                }}
              >
                {t(
                  batch.state === "expired"
                    ? "dictation_reapprove"
                    : "dictation_approve"
                )}
              </Button>
            )}
          </>
        )}
      </BatchHeader>
      {query.isPending && <Card loading />}
      {query.isError && (
        <ReadError
          detail
          error={query.error}
          retry={() => void query.refetch()}
        />
      )}
      {mutation.isError && (
        <Alert
          type="error"
          title={t("dictation_write_error")}
          action={
            <Button
              onClick={() => {
                mutation.reset();
                void query.refetch();
              }}
            >
              {t("dictation_refresh")}
            </Button>
          }
        />
      )}
      {batch && (
        <>
          <Card
            aria-labelledby="dictation-batch"
            title={
              <h2 id="dictation-batch">
                {t("dictation_scope", {
                  total: batch.total,
                  sentences: batch.sentence_count,
                  entries: batch.entry_count
                })}
              </h2>
            }
            extra={<BatchStatus state={batch.state} />}
          >
            <Flex vertical gap={8}>
              {batch.error && <Alert type="error" title={batch.error} />}
              <Typography.Text type="secondary">{batch.id}</Typography.Text>
              {batch.manifest_hash && (
                <Space wrap>
                  <strong>
                    {t("dictation_quote", {
                      count: batch.quoted_characters,
                      usd: estimates(batch.quoted_characters)
                    })}
                  </strong>
                  <Typography.Text type="secondary">
                    {t("dictation_rate")}
                  </Typography.Text>
                </Space>
              )}
              {batch.max_characters > 0 && (
                <Space wrap>
                  <span>
                    {t("dictation_spent", {
                      used: batch.spent_characters,
                      cap: batch.max_characters
                    })}
                  </span>
                  {batch.expires_at && (
                    <span>
                      {t("dictation_expires", {
                        time: new Date(batch.expires_at).toLocaleString(
                          i18n.language
                        )
                      })}
                    </span>
                  )}
                </Space>
              )}
              <span role="status">
                {batch.state === "checking"
                  ? t("dictation_checked", {
                      checked: batch.items.filter(
                        (i) => i.characters > 0 || i.error
                      ).length,
                      total: batch.total
                    })
                  : t("dictation_progress", {
                      generated: batch.generated,
                      total: batch.total,
                      accepted: batch.accepted,
                      published: batch.published,
                      entries: batch.entry_count,
                      imported: batch.imported
                    })}
              </span>
            </Flex>
          </Card>
          <DictationItems
            key={`${batch.id}/${batch.state}`}
            batch={batch}
            busy={busy}
            review={(items, onSuccess) =>
              submit(
                () => api.dictationBatches.review(id, { items }),
                onSuccess
              )
            }
          />
          {dialog === "revoke" && (
            <Modal
              open
              width="min(480px, calc(100vw - 32px))"
              title={t("dictation_revoke")}
              okText={t("dictation_revoke")}
              okButtonProps={{ danger: true, disabled: busy }}
              cancelText={t("cancel")}
              confirmLoading={mutation.isPending}
              onCancel={() => {
                if (!mutation.isPending) setDialog(undefined);
              }}
              onOk={() => submit(() => api.dictationBatches.revoke(id))}
            >
              {t("dictation_revoke_effect")}
            </Modal>
          )}
          {dialog &&
            dialog !== "revoke" &&
            canApprove &&
            dialog.manifest === batch.manifest_hash && (
              <BatchApproval
                batch={batch}
                busy={mutation.isPending}
                failed={mutation.isError}
                disabled={query.isError || query.isFetching}
                close={() => setDialog(undefined)}
                onApprove={(limit) =>
                  submit(() =>
                    api.dictationBatches.approve(id, {
                      manifest_hash: dialog.manifest,
                      max_characters: limit
                    })
                  )
                }
              />
            )}
        </>
      )}
    </>
  );
}

export function DictationBatches() {
  const { t } = useVoiceTranslation();
  const allowed = useIsSuperAdmin();
  const account = useAuthStore((s) => s.profile?.id);
  const [search] = useSearchParams();
  const id = search.get("batch");
  if (!allowed || !account)
    return <Result status="403" title={t("dictation_denied")} />;
  return (
    <Flex
      vertical
      className={
        id
          ? "voice-library dictation-batches"
          : "admin-list-page dictation-batches"
      }
    >
      {id ? (
        <BatchDetail key={id} account={account} id={id} />
      ) : (
        <BatchList account={account} />
      )}
    </Flex>
  );
}
