import { useFormGenerationTranslation } from "./formGenerationMessages";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { Button, Card, Tabs, Typography } from "@tsz/ui/admin/display";
import { Dropdown } from "@tsz/ui/admin/overlays";
import { ChevronDown } from "lucide-react";
import { convertDictionaryToUnified } from "@tsz/shared";
import { AdminTable } from "@/components/AdminTable";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useFormTypeLabel } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import type { FormReview, ReviewRow } from "./useFormReview";
import {
  FormConversation,
  ReviewActions,
  ReviewStatus
} from "./FormConversation";

function Spelling({ row, label }: { row: ReviewRow; label: string }) {
  const { t } = useFormGenerationTranslation();
  const { uk, us } = row.current;
  const ask = (dialect: "uk" | "us") =>
    row.open({ dialect, field: "spelling" });
  if (uk.spelling === us.spelling)
    return (
      <Dropdown
        trigger={["click"]}
        menu={{
          items: [
            { key: "uk", label: t("review_uk_spelling") },
            { key: "us", label: t("review_us_spelling") }
          ],
          onClick: ({ key }) => ask(key === "uk" ? "uk" : "us")
        }}
      >
        <Button
          type="text"
          size="small"
          disabled={row.disabled}
          aria-label={t("review_ask_spelling", { label })}
          className="form-review-value"
        >
          <strong className="tsz-words">{uk.spelling}</strong>
          <ChevronDown size={13} aria-hidden="true" />
        </Button>
      </Dropdown>
    );
  return (
    <div className="form-review-spellings">
      {(["uk", "us"] as const).map((side) => (
        <Button
          key={side}
          type="text"
          size="small"
          className="form-review-value"
          aria-label={t(
            side === "uk" ? "review_ask_uk_spelling" : "review_ask_us_spelling",
            { label }
          )}
          disabled={row.disabled}
          onClick={() => ask(side)}
        >
          <Typography.Text type="secondary">
            {t(side === "uk" ? "review_uk" : "review_us")}
          </Typography.Text>
          <strong className="tsz-words">{row.current[side].spelling}</strong>
        </Button>
      ))}
    </div>
  );
}

function Sound({
  row,
  label,
  side,
  dictionaryIPA
}: {
  row: ReviewRow;
  label: string;
  side: "uk" | "us";
  dictionaryIPA: boolean;
}) {
  const { spelling, dict_phonetic: ipa } = row.current[side];
  const result = convertDictionaryToUnified(ipa, spelling, side, "citation");
  const value = !dictionaryIPA && result.ok ? result.value : ipa;
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const name = editor(side === "uk" ? "dialect_uk" : "dialect_us");
  return (
    <Button
      type="text"
      size="small"
      disabled={row.disabled}
      className="form-review-value"
      aria-label={t(
        side === "uk" ? "review_ask_uk_sound" : "review_ask_us_sound",
        { label }
      )}
      title={
        t(side === "uk" ? "review_uk_ipa" : "review_us_ipa") +
        " · " +
        (ipa || t("review_missing"))
      }
      onClick={() => row.open({ dialect: side, field: "dict_phonetic" })}
    >
      <span className="form-review-mobile-label">{name}</span>
      <span className="tsz-phonetics">
        {value
          ? value.startsWith("/")
            ? value
            : "/" + value + "/"
          : t("review_missing")}
      </span>
    </Button>
  );
}

export function FormReviewTable({
  review,
  title,
  dictionaryIPA = false
}: {
  review: FormReview;
  title: string;
  dictionaryIPA?: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const posLabel = usePartOfSpeechLabel();
  const formLabel = useFormTypeLabel();
  const label = (r: ReviewRow) => formLabel(r.current.form_type);
  const items = review.groups.map(({ pos, rows }) => {
    const saved = rows.filter(
      (r) => r.configured && !r.data.versions.length
    ).length;
    const waiting = rows.filter(
      (r) => r.data.proposal || r.data.editing
    ).length;
    return {
      key: pos,
      label:
        posLabel(pos) +
        (waiting ? " · " + t("review_pending_count", { count: waiting }) : ""),
      children: (
        <Card
          size="small"
          className="form-review-card"
          title={
            <h2>
              {posLabel(pos)}
              <span>{t("review_form_count", { count: rows.length })}</span>
            </h2>
          }
          extra={
            <Typography.Text type="secondary">
              {saved > 0
                ? t("review_configured", { count: saved }) + " · "
                : ""}
              {dictionaryIPA ? t("form_chat_ipa") : editor("reading_citation")}
            </Typography.Text>
          }
        >
          <AdminTable<ReviewRow>
            tableId="lexicon-form-review"
            showColumnSettings={false}
            rowKey="key"
            size="middle"
            pagination={false}
            dataSource={rows}
            tableLayout="fixed"
            caption={<span className="sr-only">{title}</span>}
            onRow={(row) => ({
              className: row.active ? "form-review-selected" : ""
            })}
            expandable={{
              showExpandColumn: false,
              expandedRowKeys: review.active ? [review.active.key] : [],
              expandedRowRender: (row) => (
                <FormConversation label={label(row)} row={row} />
              )
            }}
            columns={[
              {
                key: "type",
                title: t("entry_ai_form_column"),
                width: "19%",
                render: (_, row) => (
                  <div className="form-review-type">
                    <strong>{label(row)}</strong>
                    <ReviewStatus row={row} />
                  </div>
                )
              },
              {
                key: "spelling",
                title: t("review_spelling"),
                width: "23%",
                render: (_, row) => <Spelling row={row} label={label(row)} />
              },
              {
                key: "uk",
                title: t("review_uk_sound"),
                render: (_, row) => (
                  <Sound
                    dictionaryIPA={dictionaryIPA}
                    row={row}
                    label={label(row)}
                    side="uk"
                  />
                )
              },
              {
                key: "us",
                title: t("review_us_sound"),
                render: (_, row) => (
                  <Sound
                    dictionaryIPA={dictionaryIPA}
                    row={row}
                    label={label(row)}
                    side="us"
                  />
                )
              },
              {
                key: "actions",
                title: editor("actions"),
                width: 148,
                align: "right",
                render: (_, row) => (
                  <ReviewActions row={row} label={label(row)} />
                )
              }
            ]}
          />
        </Card>
      )
    };
  });
  return items.length === 1 ? (
    items[0]!.children
  ) : (
    <Tabs size="small" items={items} />
  );
}
