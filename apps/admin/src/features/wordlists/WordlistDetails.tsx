import { useReloadProtection } from "@tsz/shared/recovery";
import { useContentTranslation, ContentText } from "@/features/content/i18n";
import {
  WordlistId,
  WordlistTime,
  WordlistVisibility,
  WordlistReviewState
} from "./WordlistSummary";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  EmptyState,
  Alert,
  Button,
  Card,
  Skeleton,
  Space,
  Tabs,
  Tag,
  Typography,
  RetryAlert
} from "@tsz/ui/admin/display";
import { Drawer, Modal, pendingModalProps } from "@tsz/ui/admin/overlays";
import { Input, Radio } from "@tsz/ui/admin/forms";
import { Pagination } from "@tsz/ui/admin/table";
import type {
  AdminWordlist,
  WordlistEntry,
  AdminWordlistReview
} from "@tsz/types";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import "@tsz/voice-editor/reader.css";
import { api, usePermission } from "@/lib/auth";
import { CustomAudio } from "./CustomAudio";
import { wordlistAudioWord } from "@tsz/shared";
import "./wordlist-details.css";

export function WordlistEntryView({
  entry,
  showTitle = true
}: {
  entry: WordlistEntry;
  showTitle?: boolean;
}) {
  return (
    <section className="wordlist-entry">
      {showTitle && (
        <Typography.Title level={5}>{entry.label}</Typography.Title>
      )}
      {entry.pos.map((pos) => (
        <div key={pos.pos_id}>
          {(showTitle || entry.pos.length > 1) && (
            <Typography.Text type="secondary">
              {pos.label ?? pos.pos}
            </Typography.Text>
          )}
          {pos.meanings.map((meaning) => (
            <div key={meaning.id}>
              {meaning.definitions.map((def) => (
                <div key={def.id}>
                  {def.texts.map((text, i) => (
                    <RichTextReadOnly
                      key={i}
                      value={text.content}
                      textRole="definition"
                    />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
const reviewColors: Record<string, string> = {
  pending: "warning",
  approved: "success",
  rejected: "error",
  cancelled: "default"
};
function ManagementSummary({ row }: { row: AdminWordlist }) {
  const { t, i18n } = useContentTranslation();
  const list = row.wordlist;
  return (
    <div className="wordlist-summary">
      <div>
        <WordlistVisibility row={row} />
        <WordlistReviewState state={row.review_state} />
        <span>
          {t("creator")}　{list.owner_name}
        </span>
        <WordlistTime value={list.created_at} />
      </div>
      <div>
        <span className="wordlist-detail-id">
          ID <WordlistId full id={list.id} />
        </span>
        <span>
          {t("likes")} {row.like_count?.toLocaleString(i18n.language) ?? "—"}
        </span>
        <span>
          {t("favourites")}{" "}
          {row.favorite_count?.toLocaleString(i18n.language) ?? "—"}
        </span>
        <span>
          {t("tips")} {row.tip_amount}
        </span>
      </div>
    </div>
  );
}

function ReviewHistory({ records }: { records: AdminWordlistReview[] }) {
  const { t } = useContentTranslation();
  return (
    <div className="wordlist-history">
      {records.map((record) => (
        <article key={record.id}>
          <div className="wordlist-history-title">
            <WordlistReviewState state={record.state} />
            <strong>{record.name}</strong>
          </div>
          <dl>
            <div>
              <dt>{t("submitted_at")}</dt>
              <dd>
                <WordlistTime value={record.created_at} />
              </dd>
            </div>
            <div>
              <dt>{t("reviewer")}</dt>
              <dd>
                {record.reviewer_name ||
                  record.reviewer_id ||
                  (record.decided_at ? t("not_provided") : "—")}
              </dd>
            </div>
            <div>
              <dt>{t("reviewed_at")}</dt>
              <dd>
                <WordlistTime value={record.decided_at} />
              </dd>
            </div>
          </dl>
          {record.reason && (
            <div className="wordlist-review-reason">
              <span>{t("review_reason")}</span>
              {record.reason}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

export function WordlistDetails({
  row,
  adminId,
  reviewMode = false,
  onClose
}: {
  row: AdminWordlist;
  adminId: string;
  reviewMode?: boolean;
  onClose: () => void;
}) {
  const { t } = useContentTranslation();
  const client = useQueryClient();
  const list = row.wordlist;
  const bodyStart = useRef<HTMLDivElement>(null);
  const reviewLabels: Record<string, string> = {
    pending: t("pending"),
    approved: t("review_approved"),
    rejected: t("review_rejected"),
    cancelled: t("cancelled")
  };

  const canReview = usePermission("wordlists.review");
  const [tab, setTab] = useState(reviewMode ? "reviews" : "current");
  const [page, setPage] = useState(1);
  const [requestId, setRequestId] = useState<string>();
  const [action, setAction] = useState<{
    kind: "approve" | "reject";
    request: AdminWordlistReview;
  } | null>(null);
  const [rejection, setRejection] = useState<{
    id: string;
    revision: number;
    text: string;
  }>();
  const reason =
    action?.kind === "reject" &&
    rejection?.id === action.request.id &&
    rejection.revision === action.request.submitted_revision
      ? rejection.text
      : "";
  const [error, setError] = useState<React.ReactNode>("");
  const [busy, setBusy] = useState(false);
  useReloadProtection(
    "wordlist-review",
    busy
      ? "saving"
      : action?.kind === "reject" && reason.trim()
        ? "dirty"
        : "clean"
  );
  const key = ["admin-wordlists", adminId, list.id];
  const reviews = useQuery({
    queryKey: [...key, "reviews"],
    queryFn: ({ signal }) => api.wordlists.reviews(list.id, { signal }),
    enabled: tab === "reviews"
  });
  const current: AdminWordlistReview | undefined =
    reviews.data?.items.find((r) => r.id === requestId) ??
    reviews.data?.items[0];
  // 打开确认后锁定看到的申请。回读可重排列表，但不能将操作或理由移给另一条申请。
  function beginDecision(
    kind: "approve" | "reject",
    request: AdminWordlistReview
  ) {
    setRequestId(request.id);
    setAction({ kind, request });
    setError("");
  }
  const staleDecision =
    !!action &&
    (reviews.isError ||
      current?.state !== "pending" ||
      current.id !== action.request.id ||
      current.submitted_revision !== action.request.submitted_revision);
  const items = useQuery({
    queryKey: [...key, "items", tab, current?.id, page, list.revision],
    enabled: tab === "current" || (reviewMode && !!current),
    queryFn: ({ signal }) =>
      tab === "current"
        ? api.wordlists.currentItems(
            list.id,
            { page, page_size: 20 },
            { signal }
          )
        : api.wordlists.items(
            list.id,
            current!.id,
            { page, page_size: 20 },
            { signal }
          )
  });
  const customIds =
    items.data?.items.flatMap((item) =>
      item.custom_word && item.item_id ? [item.item_id] : []
    ) ?? [];
  const audio = useQuery({
    queryKey: [...key, "custom-audio", tab, current?.id, customIds],
    enabled:
      customIds.length > 0 && (tab === "current" || (reviewMode && !!current)),
    retry: false,
    queryFn: ({ signal }) =>
      tab === "current"
        ? api.wordlists.customAudio(list.id, customIds, { signal })
        : api.wordlists.reviewCustomAudio(list.id, current!.id, customIds, {
            signal
          }),
    refetchInterval: (query) =>
      !query.state.error &&
      query.state.data?.items.some((item) =>
        ["queued", "processing", "refunding"].includes(item.status)
      )
        ? 3000
        : false
  });
  const audioByItem = new Map(
    audio.data?.items.map((item) => [item.item_id, item])
  );
  async function decide() {
    if (!reviewMode || !canReview || staleDecision || !action || busy) return;
    if (action.kind === "reject" && !reason.trim()) {
      setError(<ContentText message="reject_reason_required" />);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.wordlists.decision(list.id, action.request.id, {
        expected_revision: action.request.submitted_revision,
        approve: action.kind === "approve",
        reason: action.kind === "approve" ? null : reason.trim()
      });
      await client.invalidateQueries({
        queryKey: ["admin-wordlists", adminId]
      });
      onClose();
    } catch {
      setError(<ContentText message="review_uncertain" />);
    } finally {
      setBusy(false);
    }
  }
  const total = items.data?.pagination.total ?? 0;
  const first = (page - 1) * 20 + 1;
  const managementFooter =
    !reviewMode && tab === "current" && items.isSuccess && total > 0 ? (
      <div className="wordlist-detail-footer">
        <span>
          {first}–{Math.min(page * 20, total)} /{" "}
          {t("wordlist_entries", { count: total })}
        </span>
        <Pagination
          current={page}
          pageSize={20}
          total={total}
          showSizeChanger={false}
          onChange={(next) => {
            setPage(next);
            if (bodyStart.current?.parentElement)
              bodyStart.current.parentElement.scrollTop = 0;
          }}
        />
      </div>
    ) : null;
  return (
    <>
      <Drawer
        aria-label={list.name}
        title={
          reviewMode ? (
            list.name
          ) : (
            <span className="wordlist-drawer-title">{list.name}</span>
          )
        }
        fillHeight={!reviewMode}
        rootClassName={reviewMode ? undefined : "wordlist-management-detail"}
        open
        size={800}
        footer={
          !reviewMode ? (
            managementFooter
          ) : (
            <>
              {tab === "reviews" &&
                !reviews.isError &&
                current?.state === "pending" &&
                canReview && (
                  <Space>
                    <Button
                      type="primary"
                      onClick={() => beginDecision("approve", current)}
                    >
                      {t("approve_review")}
                    </Button>
                    <Button
                      danger
                      onClick={() => beginDecision("reject", current)}
                    >
                      {t("reject")}
                    </Button>
                  </Space>
                )}
            </>
          )
        }
        onClose={() => {
          if (!busy) onClose();
        }}
      >
        {reviewMode ? (
          <Typography.Paragraph>
            {t("creator_prefix")}
            {list.owner_name} · ID：{list.id}
          </Typography.Paragraph>
        ) : (
          <div ref={bodyStart}>
            <ManagementSummary row={row} />
          </div>
        )}
        <Tabs
          variant={reviewMode ? "line" : "pill"}
          activeKey={tab}
          onChange={(v) => {
            setTab(v);
            setPage(1);
          }}
          items={[
            { key: "current", label: t("current_content") },
            { key: "reviews", label: t("review_history") }
          ]}
        />
        {tab === "reviews" && (
          <>
            {reviews.isError ? (
              <RetryAlert
                title={t("reviews_failed")}
                retryLabel={t("retry")}
                onRetry={() => void reviews.refetch()}
              />
            ) : reviews.isPending ? (
              <Skeleton active paragraph={{ rows: 5 }} />
            ) : !current ? (
              <EmptyState description={t("no_public_review")} />
            ) : !reviewMode ? (
              <ReviewHistory records={reviews.data.items} />
            ) : (
              <>
                <Radio.Group
                  aria-label={t("review_history")}
                  value={current.id}
                  onChange={(e) => {
                    setRequestId(e.target.value);
                    setPage(1);
                  }}
                >
                  <Space wrap>
                    {reviews.data.items.map((r) => (
                      <Radio key={r.id} value={r.id}>
                        <Tag color={reviewColors[r.state]}>
                          {reviewLabels[r.state] ?? r.state}
                        </Tag>
                        {r.name}
                      </Radio>
                    ))}
                  </Space>
                </Radio.Group>
                <p>
                  {t("submitted_name_prefix")}
                  {current.name}
                </p>
                <p>
                  {t("reviewer_prefix")}
                  {current.reviewer_name ||
                    current.reviewer_id ||
                    (current.decided_at ? t("not_provided") : "—")}
                </p>
                {current.decided_at && (
                  <p>
                    {t("reviewed_at_prefix")}
                    {new Date(current.decided_at).toLocaleString("zh-CN")}
                  </p>
                )}
                {current.reason && (
                  <p>
                    {t("review_reason_prefix")}
                    {current.reason}
                  </p>
                )}
              </>
            )}
          </>
        )}
        {(tab === "current" || (reviewMode && current)) &&
          (items.isError ? (
            <RetryAlert
              title={t("entries_failed")}
              retryLabel={t("retry")}
              onRetry={() => void items.refetch()}
            />
          ) : items.isPending ? (
            <Skeleton active paragraph={{ rows: 7 }} />
          ) : (
            <>
              {audio.isError && (
                <Alert
                  type="warning"
                  title={t("audio_unavailable")}
                  action={
                    <Button onClick={() => void audio.refetch()}>
                      {t("retry")}
                    </Button>
                  }
                />
              )}
              {items.data.items.length === 0 && (
                <EmptyState description={t("no_items")} />
              )}
              {items.data.items.map((item, index) => {
                const custom = item.custom_word;
                const sound = item.item_id
                  ? audioByItem.get(item.item_id)
                  : undefined;
                const player =
                  custom && sound?.word === wordlistAudioWord(custom.word) ? (
                    <CustomAudio
                      key={`${tab}:${current?.id}:${sound.job_id}`}
                      listId={list.id}
                      requestId={tab === "reviews" ? current?.id : undefined}
                      audio={sound}
                      compact={!reviewMode}
                    />
                  ) : null;
                const pos =
                  item.entry?.pos.length === 1 ? item.entry.pos[0] : undefined;
                const source = (
                  <Tag>{t(custom ? "custom_entry" : "platform_entry")}</Tag>
                );
                const order = first + index;
                const definition = custom ? (
                  <div className="wordlist-definition">{custom.definition}</div>
                ) : item.entry ? (
                  <WordlistEntryView
                    entry={item.entry}
                    showTitle={reviewMode}
                  />
                ) : (
                  <p>{t("content_unavailable")}</p>
                );
                const note = item.author_note && (
                  <div className="wordlist-author-note">
                    <span>{t("wordlist_author_note")}</span>
                    <span>{item.author_note}</span>
                  </div>
                );
                return (
                  <article
                    key={item.item_id ?? item.entry_id}
                    className="wordlist-detail-item"
                  >
                    {reviewMode ? (
                      <Card size="small">
                        <Space className="wordlist-detail-label">
                          <Typography.Text type="secondary">
                            {order}
                          </Typography.Text>
                          {source}
                        </Space>
                        {custom && (
                          <Typography.Title level={5}>
                            {custom.word}
                          </Typography.Title>
                        )}
                        {definition}
                        {player}
                        {note}
                      </Card>
                    ) : (
                      <>
                        <span className="wordlist-ordinal">
                          {String(order).padStart(2, "0")}
                        </span>
                        <div>
                          {(custom || item.entry) && (
                            <div className="wordlist-term">
                              <Typography.Title level={5} className="tsz-words">
                                {custom?.word ?? item.entry?.label}
                              </Typography.Title>
                              {pos && <span>{pos.label ?? pos.pos}</span>}
                              {source}
                              {player && (
                                <div className="wordlist-sound">{player}</div>
                              )}
                            </div>
                          )}
                          {definition}
                          {note}
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
              {reviewMode && (
                <Pagination
                  current={page}
                  pageSize={20}
                  total={items.data.pagination.total}
                  showSizeChanger={false}
                  onChange={setPage}
                />
              )}
            </>
          ))}
      </Drawer>
      <Modal
        title={
          action?.kind === "approve"
            ? t("confirm_approve")
            : t("reject_wordlist")
        }
        open={!!action}
        {...pendingModalProps(busy)}

        okText={t("confirm")}
        okButtonProps={{
          danger: action?.kind === "reject",
          disabled: staleDecision || !canReview
        }}
        onCancel={() => {
          if (!busy) setAction(null);
        }}
        onOk={() => void decide()}
      >
        <p>{action?.request.name}</p>
        {action?.kind === "reject" && (
          <Input.TextArea
            aria-label={t("action_reason")}
            disabled={busy}
            maxLength={1000}
            value={reason}
            onChange={(e) =>
              setRejection({
                id: action.request.id,
                revision: action.request.submitted_revision,
                text: e.target.value
              })
            }
          />
        )}
        {staleDecision && !busy ? (
          <Alert type="warning" title={t("review_request_changed")} />
        ) : (
          error && <Alert type="error" title={error} />
        )}
      </Modal>
    </>
  );
}
