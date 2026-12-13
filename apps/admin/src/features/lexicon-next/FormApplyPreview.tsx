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
  const { t } = useLexiconEditorTranslation();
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
      title="预览配置"
      width={640}
      onCancel={cancel}
      footer={
        <Space wrap>
          <Button onClick={cancel}>返回核对</Button>
          <Button
            type="primary"
            disabled={disabled || !count}
            onClick={() => confirm(selected)}
          >
            确认写入草稿
          </Button>
        </Space>
      }
    >
      {error && <Alert type="error" title={error} />}
      <div className="form-apply">
        <div role="status" className="form-apply-summary">
          <strong>
            {count ? "将写入 " + count + " 条词形" : "暂无可写入的修改"}
          </strong>
          {preserved > 0 && (
            <Typography.Text type="secondary">
              保留 {preserved} 条
            </Typography.Text>
          )}
        </div>
        {rows.map((row) => {
          const replacing = row.conflicts?.some((c) => selected.has(c.key));
          const status = replacing
            ? "替换音标"
            : !row.changed
              ? "保留"
              : row.message === "candidate_fill"
                ? "补全"
                : "新增";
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
                      {side === "uk" ? "英" : "美"}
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
                    {t(row.message)}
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
                    {c.replaceable
                      ? c.split
                        ? "拆分英美读音并替换"
                        : "替换"
                      : "保留"}
                    {c.dialect === "common"
                      ? "英美"
                      : c.dialect === "uk"
                        ? "英式"
                        : "美式"}
                    音标　{c.before} → {c.after}
                  </Checkbox>
                  {!c.replaceable && (
                    <Typography.Text type="secondary">
                      此读音已有配置，请在词形编辑器中核对。
                    </Typography.Text>
                  )}
                </div>
              ))}
            </div>
          );
        })}
        <Typography.Text type="secondary">
          写入后，请返回词条编辑器保存草稿。
        </Typography.Text>
      </div>
    </Modal>
  );
}
