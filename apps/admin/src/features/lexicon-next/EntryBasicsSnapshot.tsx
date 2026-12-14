import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  EmptyState,
  Alert,
  Button,
  Card,
  Spin,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Form, Input } from "@tsz/ui/admin/forms";
import type { NextDetectionResult } from "@tsz/types";
import { DictionaryDetectionCard } from "./DictionaryDetectionCard";

export function EntryBasicsSnapshot({
  headword,
  kind,
  detection,
  loading = false,
  error,
  onRetry
}: {
  headword: string;
  kind: "word" | "phrase";
  detection?: NextDetectionResult;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <div className="lexicon-next word-basics-workflow is-detected">
      <div className="word-step-heading">
        <span className="word-step-number">STEP 01</span>
        <Typography.Title level={2}>{t("summary_basics")}</Typography.Title>
      </div>
      <Card
        className="word-basics-input-card"
        size="small"
        title={t("next_editor_input_detection")}
        extra={
          <Tag color="blue">
            {kind === "word" ? t("next_editor_word") : t("next_editor_phrase")}
          </Tag>
        }
      >
        <Form layout="vertical">
          <Form.Item label={t("next_editor_entry_text")}>
            <Input
              aria-label={t("next_editor_entry_text")}
              className="tsz-words"
              value={detection?.surface ?? headword}
              readOnly
              size="large"
            />
          </Form.Item>
        </Form>
      </Card>
      {loading ? (
        <Card
          className="word-detection-result-card"
          title={t("next_editor_dictionary")}
        >
          <Spin aria-label={t("next_editor_dictionary_loading")} />
        </Card>
      ) : error ? (
        <Card
          className="word-detection-result-card"
          title={t("next_editor_dictionary")}
        >
          <Alert
            type="error"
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
        <DictionaryDetectionCard detection={detection} />
      ) : (
        <Card
          className="word-detection-result-card"
          title={t("next_editor_dictionary")}
        >
          <EmptyState description={t("next_editor_dictionary_no_match")} />
        </Card>
      )}
    </div>
  );
}
