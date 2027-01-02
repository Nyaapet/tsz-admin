import { useQuery } from "@tanstack/react-query";
import { wordlistAudioWord } from "@tsz/shared";
import type { AdminWordlistReview, WordlistEntry, Wordlist } from "@tsz/types";
import {
  Alert,
  Button,
  EmptyState,
  RetryAlert,
  Skeleton,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import { Pagination } from "@nyaapet/ui/admin/table";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import "@tsz/voice-editor/reader.css";
import { api } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import { CustomAudio } from "./CustomAudio";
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

export function useWordlistItems(
  adminId: string,
  list: Wordlist,
  source: "current" | AdminWordlistReview | undefined,
  page: number
) {
  const key = ["admin-wordlists", adminId, list.id];
  const request = source === "current" ? undefined : source;
  const scope = request?.id ?? source;
  const items = useQuery({
    queryKey: [
      ...key,
      "items",
      scope,
      page,
      request?.submitted_revision ?? list.revision
    ],
    enabled: source !== undefined,
    queryFn: ({ signal }) =>
      !request
        ? api.wordlists.currentItems(
            list.id,
            { page, page_size: 20 },
            { signal }
          )
        : api.wordlists.items(
            list.id,
            request.id,
            { page, page_size: 20 },
            { signal }
          )
  });
  const mismatch =
    !!request &&
    items.isSuccess &&
    items.data.revision !== request.submitted_revision;
  const customIds =
    items.data?.items.flatMap((item) =>
      item.custom_word && item.item_id ? [item.item_id] : []
    ) ?? [];
  const audio = useQuery({
    queryKey: [
      ...key,
      "custom-audio",
      scope,
      request?.submitted_revision ?? list.revision,
      customIds
    ],
    enabled:
      items.isSuccess &&
      customIds.length > 0 &&
      source !== undefined &&
      !mismatch,
    retry: false,
    queryFn: ({ signal }) =>
      !request
        ? api.wordlists.customAudio(list.id, customIds, { signal })
        : api.wordlists.reviewCustomAudio(list.id, request.id, customIds, {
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

  return { items, audio, mismatch, request, page, listId: list.id };
}

type Content = ReturnType<typeof useWordlistItems>;
export function WordlistItems({
  content,
  review = false
}: {
  content: Content;
  review?: boolean;
}) {
  const { t } = useContentTranslation();
  const { items, audio, mismatch, request, page, listId } = content;
  const first = (page - 1) * 20 + 1;
  if (items.isError || mismatch)
    return (
      <RetryAlert
        showIcon
        title={t(mismatch ? "snapshot_mismatch" : "entries_failed")}
        retryLabel={t("retry")}
        onRetry={() => void items.refetch()}
      />
    );
  if (items.isPending) return <Skeleton active paragraph={{ rows: 7 }} />;
  const audioByItem = new Map(
    audio.data?.items.map((item) => [item.item_id, item])
  );
  return (
    <>
      {audio.isError && (
        <Alert
          type="warning"
          showIcon
          title={t("audio_unavailable")}
          action={
            <Button
              size="small"
              loading={audio.isFetching}
              onClick={() => void audio.refetch()}
            >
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
        const sound =
          !audio.isError && item.item_id
            ? audioByItem.get(item.item_id)
            : undefined;
        const player =
          custom && sound?.word === wordlistAudioWord(custom.word) ? (
            <CustomAudio
              key={`${request?.id}:${sound.job_id}`}
              listId={listId}
              requestId={request?.id}
              audio={sound}
              compact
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
          <WordlistEntryView entry={item.entry} showTitle={false} />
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
            key={item.item_id ?? item.entry_id ?? order}
            className="wordlist-detail-item"
          >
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
                  {(custom || !review) && source}
                  {player && <div className="wordlist-sound">{player}</div>}
                </div>
              )}
              {definition}
              {note}
            </div>
          </article>
        );
      })}
    </>
  );
}

export function WordlistPager({
  content,
  onChange
}: {
  content: Content;
  onChange: (n: number) => void;
}) {
  const { t } = useContentTranslation();
  const { items, page, mismatch } = content;
  if (!items.isSuccess || mismatch) return null;
  const total = items.data.pagination.total;
  return (
    <div className="wordlist-pager">
      <span>
        {total > 0 && (
          <>
            {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} /{" "}
          </>
        )}
        {t("wordlist_entries", { count: total })}
      </span>
      {total > 20 && (
        <Pagination
          current={page}
          pageSize={20}
          total={total}
          showSizeChanger={false}
          onChange={onChange}
        />
      )}
    </div>
  );
}
