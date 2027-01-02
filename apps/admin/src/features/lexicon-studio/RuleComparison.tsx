import { useState, useMemo } from "react";
import { Button, Space, Alert } from "@nyaapet/ui/admin/display";
import { Checkbox, Select } from "@nyaapet/ui/admin/forms";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { templateLabel, type Template } from "./model";
import { applyDiff, compareLines } from "./workspace";
import { useStudioT } from "./messages";

export function RuleComparison({
  before,
  candidate,
  versions = [],
  apply,
  close,
  busy
}: {
  before: string;
  candidate?: string;
  versions?: Template[];
  apply: (text: string) => void;
  close: () => void;
  busy: boolean;
}) {
  const t = useStudioT();
  const [id, setId] = useState(
    versions.find((v) => v.text !== before)?.id ?? versions[0]?.id
  );
  const after = candidate ?? versions.find((v) => v.id === id)?.text ?? "";
  const rows = useMemo(() => compareLines(before, after), [before, after]);
  const [chosen, setChosen] = useState<Set<number> | null>(null);
  const all = new Set(rows.map((_, i) => i));
  const selected = chosen ?? all;
  const result = applyDiff(rows, selected).trim();
  const different = rows.some((row) => !row.same);
  let number = 0;
  return (
    <Modal
      open
      width={800}
      title={t("compare")}
      onCancel={close}
      okText={t("useDiff")}
      cancelText={t("cancel")}
      okButtonProps={{
        disabled:
          busy || !result || result === before.trim() || result.length > 4000
      }}
      onOk={() => {
        if (
          result &&
          result !== before.trim() &&
          result.length <= 4000 &&
          !busy
        )
          apply(result);
      }}
    >
      <div className="studio-compare-bar">
        {versions.length > 0 && (
          <Select
            aria-label={t("compareWith")}
            value={id}
            options={versions.map((v) => ({
              value: v.id,
              label: templateLabel(v.name, v.version)
            }))}
            onChange={(value) => {
              setId(value);
              setChosen(null);
            }}
          />
        )}
        <Space wrap>
          <Button size="small" onClick={() => setChosen(null)}>
            {t("acceptAll")}
          </Button>
          <Button size="small" onClick={() => setChosen(new Set())}>
            {t("resetDiff")}
          </Button>
        </Space>
      </div>
      <div className="studio-differences">
        {!different ? (
          <p>{t("noDiff")}</p>
        ) : (
          rows.map((row, i) =>
            row.same ? (
              <div key={i}>{row.before[0]}</div>
            ) : (
              <div className="studio-diff-item" key={i}>
                <Checkbox
                  checked={selected.has(i)}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(i);
                    else next.delete(i);
                    setChosen(next);
                  }}
                >
                  {t("acceptChange", { count: ++number })}
                </Checkbox>
                <div className="studio-diff-pair">
                  <div>
                    <strong>{t("currentRules")}</strong>
                    <pre>{row.before.join("\n") || "—"}</pre>
                  </div>
                  <div>
                    <strong>{t("candidateRules")}</strong>
                    <pre>{row.after.join("\n") || "—"}</pre>
                  </div>
                </div>
              </div>
            )
          )
        )}
      </div>
      <div role="status">{result.length} / 4000</div>
      {result.length > 4000 && <Alert type="error" title={t("over")} />}
    </Modal>
  );
}
