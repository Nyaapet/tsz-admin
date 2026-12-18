import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Space, Typography } from "@tsz/ui/admin/display";
import type { NextSentenceReferencingEntry } from "@tsz/types";
import { Link } from "react-router-dom";
import { useSentenceTranslation } from "@/features/sentences/i18n";
import { fetchSentenceReferencingEntries } from "@/lib/auth";

export const sentenceReferencingEntriesKey = [
  "admin-lexicon-next",
  "sentence-referencing-entries"
] as const;

export function useSentenceReferencingEntries(
  accountId: string | undefined,
  sentenceIds: string[]
) {
  const ids = [...sentenceIds].sort();
  return useQuery({
    queryKey: [...sentenceReferencingEntriesKey, accountId, ids],
    queryFn: () => fetchSentenceReferencingEntries(ids),
    enabled: ids.length > 0,
    retry: false
  });
}

export function SentenceReferencingEntries({
  sentenceId,
  target,
  referenceCount,
  query,
  onMore
}: {
  sentenceId: string;
  target: string;
  referenceCount: number;
  query: ReturnType<typeof useSentenceReferencingEntries>;
  onMore?: () => void;
}) {
  const { t } = useSentenceTranslation();
  if (referenceCount === 0) {
    return (
      <Typography.Text type="secondary">
        {t("next_no_referencing_entries")}
      </Typography.Text>
    );
  }
  if (query.isError) {
    return onMore ? (
      <Button size="small" type="link" onClick={() => void query.refetch()}>
        {t("retry")}
      </Button>
    ) : (
      <Alert
        type="error"
        title={t("next_references_failed")}
        action={
          <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
        }
      />
    );
  }
  if (!query.data) {
    return (
      <Typography.Text type="secondary">
        {t("next_references_loading")}
      </Typography.Text>
    );
  }
  const entries = query.data.items.filter(
    (entry) => entry.sentence_id === sentenceId
  );
  if (entries.length === 0) {
    return (
      <Typography.Text type="secondary">
        {t("next_no_referencing_entries")}
      </Typography.Text>
    );
  }
  const visible = onMore ? entries.slice(0, 2) : entries;
  return (
    <Space wrap size="small">
      {visible.map((entry) => (
        <Link
          className="ui-typography ui-link"
          key={entry.entry_id}
          to={entryMeaningsPath(entry, target)}
        >
          {entry.headword}
        </Link>
      ))}
      {onMore && entries.length > visible.length && (
        <Button type="link" size="small" onClick={onMore}>
          {t("next_more_entries", { count: entries.length - visible.length })}
        </Button>
      )}
    </Space>
  );
}

function entryMeaningsPath(
  entry: NextSentenceReferencingEntry,
  target: string
) {
  const search = new URLSearchParams({
    target_language: "en",
    target_locale: target,
    medium_locale: entry.medium_locale,
    step: "meanings"
  });
  return `/lexicon-next/${encodeURIComponent(entry.entry_id)}?${search}`;
}
