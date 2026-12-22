import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  EmptyState,
  Alert,
  Button,
  Card,
  Skeleton
} from "@tsz/ui/admin/display";
import type { NextDetectionResult } from "@tsz/types";
import { DictionaryDetectionCard } from "./DictionaryDetectionCard";

export function EntryBasicsSnapshot({
  detection,
  loading = false,
  error,
  onRetry
}: {
  detection?: NextDetectionResult;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <div className="lexicon-next word-basics-workflow is-detected">
      {loading ? (
        <Card
          className="word-detection-result-card"
          title={<h2>{t("next_editor_dictionary")}</h2>}
        >
          <div aria-label={t("next_editor_dictionary_loading")} role="group">
            <Skeleton title={false} paragraph={{ rows: 3 }} />
          </div>
        </Card>
      ) : error ? (
        <Card
          className="word-detection-result-card"
          title={<h2>{t("next_editor_dictionary")}</h2>}
        >
          <Alert
            type={onRetry ? "error" : "info"}
            showIcon
            title={t("next_editor_dictionary_failed")}
            description={
              error instanceof Error
                ? error.message
                : t("next_editor_request_failed")
            }
            action={onRetry && <Button onClick={onRetry}>{t("retry")}</Button>}
          />
        </Card>
      ) : detection ? (
        <DictionaryDetectionCard detection={detection} snapshot={!onRetry} />
      ) : (
        <Card
          className="word-detection-result-card"
          title={<h2>{t("next_editor_dictionary")}</h2>}
        >
          <EmptyState description={t("next_editor_dictionary_no_match")} />
        </Card>
      )}
    </div>
  );
}
