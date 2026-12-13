import { useFormGenerationTranslation } from "./formGenerationMessages";
import { useState } from "react";
import { Alert, Button, Space, Tag, Typography } from "@tsz/ui/admin/display";
import { Checkbox } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { useFormTypeLabel } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import type { CandidateImportRow } from "@/features/dictionary/assistant/formCandidatesModel";

export function FormApplyPreview({
  rows,
  error,
  confirm,
  cancel,
  disabled
}: {
  rows: CandidateImportRow[];
  error: string;
  confirm: (selected: ReadonlySet<string>) => void;
  cancel: () => void;
  disabled: boolean;
}) {
  const [selected, setSelected] = useState(new Set<string>());
  const { t: editor } = useLexiconEditorTranslation();
  const { t } = useFormGenerationTranslation();
  const pos = usePartOfSpeechLabel();
  const form = useFormTypeLabel();
  const changed = (row: CandidateImportRow) =>
    row.changed || row.conflicts?.some((c) => selected.has(c.key));
  const count = rows.filter(changed).length;
  const preserved = rows.length - count;
  function pronunciation(row: CandidateImportRow, side: "uk" | "us") {
    const change = row.conflicts?.find(
      (c) =>
        (c.dialect === "common" || c.dialect === side) && selected.has(c.key)
    );
    return change?.after || row[side].dict_phonetic || "—";
  }
  return (
    <Modal
      open
      title={t("review_preview")}
      width={640}
      onCancel={cancel}
      footer={
        <Space wrap>
          <Button onClick={cancel}>{t("review_return")}</Button>
          <Button
            type="primary"
            disabled={disabled || !count}
            onClick={() => confirm(selected)}
          >
            {t("review_confirm")}
          </Button>
        </Space>
      }
    >
      {error && <Alert type="error" title={error} />}
      <div className="form-apply">
        <div role="status" className="form-apply-summary">
          <strong>
            {count ? t("review_to_apply", { count }) : t("review_no_changes")}
          </strong>
          {preserved > 0 && (
            <Typography.Text type="secondary">
              {t("review_preserved", { count: preserved })}
            </Typography.Text>
          )}
        </div>
        {rows.map((row) => {
          const replacing = row.conflicts?.some((c) => selected.has(c.key));
          const status = replacing
            ? t("review_replace_ipa")
            : !row.changed
              ? t("review_keep")
              : row.message === "candidate_fill"
                ? t("review_complete")
                : t("review_add");
          return (
            <div className="form-apply-row" key={row.key}>
              <div className="form-apply-title">
                <strong>
                  {pos(row.pos)} · {form(row.form_type)}
                </strong>
                <Tag
                  color={
                    replacing
                      ? "warning"
                      : row.changed
                        ? "processing"
                        : "default"
                  }
                >
                  {status}
                </Tag>
              </div>
              <div className="form-apply-values">
                <strong className="tsz-words">
                  {row.uk.spelling}
                  {row.us.spelling !== row.uk.spelling &&
                    " / " + row.us.spelling}
                </strong>
                {(["uk", "us"] as const).map((side) => (
                  <div key={side}>
                    <Typography.Text type="secondary">
                      {t(side === "uk" ? "review_uk" : "review_us")}
                    </Typography.Text>{" "}
                    <span className="tsz-phonetics">
                      {pronunciation(row, side)}
                    </span>
                  </div>
                ))}
              </div>
              {!row.changed &&
                row.message &&
                row.message !== "candidate_filled" && (
                  <Typography.Text type="secondary">
                    {editor(row.message)}
                  </Typography.Text>
                )}
              {row.conflicts?.map((c) => (
                <div className="form-apply-conflict" key={c.key}>
                  <Checkbox
                    checked={selected.has(c.key)}
                    disabled={!c.replaceable || disabled}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(c.key);
                      else next.delete(c.key);
                      setSelected(next);
                    }}
                  >
                    {t(
                      c.replaceable
                        ? c.split
                          ? "review_split_sound"
                          : "review_replace_sound"
                        : "review_keep_sound",
                      {
                        dialect:
                          c.dialect === "common"
                            ? t("review_common")
                            : editor(
                                c.dialect === "uk" ? "dialect_uk" : "dialect_us"
                              )
                      }
                    )}
                    　{c.before} → {c.after}
                  </Checkbox>
                  {!c.replaceable && (
                    <Typography.Text type="secondary">
                      {t("review_protected")}
                    </Typography.Text>
                  )}
                </div>
              ))}
            </div>
          );
        })}
        <Typography.Text type="secondary">
          {t("review_save_hint")}
        </Typography.Text>
      </div>
    </Modal>
  );
}
