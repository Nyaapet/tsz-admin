import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { NextSentenceVariant } from "@tsz/types";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Card } from "@tsz/ui/admin/display";
import { Select } from "@tsz/ui/admin/forms";
import type { LexiconNextRequests } from "@/pages/LexiconNext";

export function SentenceMetadataFields({
  value,
  requests,
  disabled,
  onChange
}: {
  value: NextSentenceVariant;
  requests: LexiconNextRequests;
  disabled: boolean;
  onChange: (value: NextSentenceVariant) => void;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const catalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests.equivalentCatalog,
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  const metadata = value.metadata ?? {
    register_ids: [],
    domain_ids: [],
    sources: []
  };
  return (
    <Card
      title={t("next_sentence_source_details")}
      size="small"
      extra={
        <Button
          size="small"
          disabled={disabled}
          loading={catalog.isFetching}
          onClick={() => void catalog.refetch()}
        >
          {t("next_sentence_refresh_catalog")}
        </Button>
      }
    >
      {catalog.isError && (
        <Alert
          type="error"
          title={t("next_sentence_catalog_failed")}
          action={
            <Button onClick={() => void catalog.refetch()}>{t("retry")}</Button>
          }
        />
      )}
      <div className="next-sentence-fields">
        {(["register_ids", "domain_ids", "tag_ids"] as const).map((field) => {
          const rows =
            catalog.data?.[
              field === "register_ids"
                ? "registers"
                : field === "tag_ids"
                  ? "tags"
                  : "domains"
            ] ?? [];
          const label =
            field === "register_ids"
              ? t("next_sentence_register")
              : field === "tag_ids"
                ? t("lex_tags")
                : t("next_sentence_domain");
          const selected = metadata[field] ?? [];
          const missing = selected.some(
            (id) => !rows.some((row) => row.id === id)
          );
          return (
            <label key={field}>
              {label}
              <Select
                mode="multiple"
                aria-label={label}
                value={selected}
                loading={catalog.isPending}
                disabled={disabled || !catalog.data || !rows.length}
                options={[
                  ...rows.map((row) => ({
                    value: row.id,
                    label: localizedCatalogName(row, i18n.language)
                  })),
                  ...selected
                    .filter((id) => !rows.some((row) => row.id === id))
                    .map((id) => ({
                      value: id,
                      label: t("next_sentence_missing_option"),
                      disabled: true
                    }))
                ]}
                onChange={(ids) =>
                  onChange({
                    ...value,
                    metadata: { ...metadata, [field]: ids }
                  })
                }
              />
              {missing && catalog.data && (
                <span role="alert">{t("next_sentence_metadata_stale")}</span>
              )}
            </label>
          );
        })}
      </div>
    </Card>
  );
}
