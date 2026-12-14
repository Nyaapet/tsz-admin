import { ExampleConversation } from "./ExampleConversation";
import { Sparkles } from "lucide-react";
import { type ReactNode, useState } from "react";
import { expandFormContents, regionalVariants } from "@tsz/shared";
import type { NextDraft, ExampleValue } from "@tsz/types";
import {
  Alert,
  Button,
  Card,
  Space,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Checkbox, Input, Select } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import { sentenceLevels } from "./sentenceModel";
import {
  type ConfiguredExample,
  type ExampleReview,
  type ExampleRow,
  validExample
} from "./useExampleReview";
import "./ExampleReview.css";

function Sentence({
  value,
  highlight
}: {
  value: ExampleValue;
  highlight?: RegExp;
}) {
  return (
    <div className="example-review-text">
      <div lang="en">
        {highlight
          ? value.text
              .split(highlight)
              .map((s, i) => (i % 2 ? <mark key={i}>{s}</mark> : s))
          : value.text}
      </div>
      {value.translation && (
        <Typography.Text type="secondary">{value.translation}</Typography.Text>
      )}
    </div>
  );
}

export function ExampleContext({
  headword,
  label,
  sense,
  target,
  configured,
  status,
  expanded,
  missing
}: {
  headword: string;
  label?: string;
  sense?: { pos: string; gloss: string };
  target: string;
  status: ReactNode;
  configured: ConfiguredExample[];
  expanded: boolean;
  missing: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const pos = usePartOfSpeechLabel();
  return (
    <Card size="small">
      <div className="lexicon-scoped-context">
        <div className="lexicon-generation-identity">
          <strong lang={target}>{headword}</strong>
          {sense && <Tag>{pos(sense.pos)}</Tag>}
          {label && <Tag>{label}</Tag>}
        </div>
        <Space wrap>
          <Typography.Text type="secondary">
            {editor(target === "en-GB" ? "british" : "american")}
          </Typography.Text>
          {status}
        </Space>
      </div>
      {sense?.gloss && <div className="example-gloss">{sense.gloss}</div>}
      <div className="example-current">
        {missing ? (
          <Alert type="warning" title={t("example_missing")} />
        ) : configured.length ? (
          <details open={expanded}>
            <summary>
              {t("example_current")} · {configured.length}
            </summary>
            {configured.map((row) => (
              <div key={row.id} className="example-line">
                <Tag>{row.level}</Tag>
                <Sentence value={row} />
              </div>
            ))}
          </details>
        ) : (
          <Typography.Text type="secondary">
            {t("example_none")}
          </Typography.Text>
        )}
      </div>
    </Card>
  );
}

function ExampleEditor({
  row,
  disabled
}: {
  row: ExampleRow;
  disabled: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const editing = row.data.editing!;
  const update = (patch: Partial<ExampleValue>) =>
    row.update({ editing: { ...editing, ...patch } });
  return (
    <div className="form-review">
      <div className="example-fields">
        <Select
          aria-label={t("example_level")}
          disabled={disabled}
          value={editing.level}
          onChange={(level) => update({ level })}
          options={sentenceLevels.map((value) => ({ label: value, value }))}
        />
        <Input.TextArea
          aria-label={t("example_text")}
          disabled={disabled}
          value={editing.text}
          rows={2}
          onChange={(e) => update({ text: e.target.value })}
        />
        {(row.current.translation || row.original.translation) && (
          <Input.TextArea
            aria-label={t("example_translation")}
            disabled={disabled}
            rows={2}
            value={editing.translation}
            onChange={(e) => update({ translation: e.target.value })}
          />
        )}
      </div>
      {!validExample(editing) && (
        <Alert type="error" title={t("example_invalid")} />
      )}
      <Space className="form-review-buttons">
        <Button disabled={disabled} onClick={row.cancel}>
          {t("review_cancel_edit")}
        </Button>
        <Button
          disabled={disabled || !validExample(editing)}
          onClick={() => row.apply(editing, "manual")}
        >
          {t("review_apply_edit")}
        </Button>
      </Space>
    </div>
  );
}

function wordPattern(draft: NextDraft, pos?: string) {
  const forms = draft.form_editor
    ? expandFormContents(draft.form_editor).pos.find((row) => row.pos === pos)
        ?.forms
    : [];
  const words = new Set(
    [
      draft.headword,
      ...(forms ?? []).flatMap((f) =>
        regionalVariants(f.regional_variants).map((v) => v.spelling)
      )
    ]
      .map((w) => w.trim())
      .filter(Boolean)
  );
  const pattern = [...words]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return pattern ? new RegExp("\\b(" + pattern + ")\\b", "gi") : undefined;
}

export function ExampleCandidates({
  review,
  draft,
  pos
}: {
  review: ExampleReview;
  draft: NextDraft;
  pos?: string;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { rows, disabled } = review;
  const [filter, setFilter] = useState("");
  const levels = sentenceLevels.filter((level) =>
    rows.some((r) => r.current.level === level)
  );
  const active = levels.includes(filter) ? filter : "";
  const shown = rows.filter((row) => !active || row.current.level === active);
  const selectable = shown.filter((row) => row.selectable);
  const checked = selectable.filter((row) => row.selected).length;
  const highlight = wordPattern(draft, pos);
  return (
    <Card
      size="small"
      className="form-review-card"
      aria-label={t("example_candidates")}
    >
      <div className="example-filters">
        <Space wrap size={4}>
          {levels.length === 1 ? (
            <strong>
              {levels[0]} · {rows.length}
            </strong>
          ) : null}
          {levels.length > 1 &&
            ["", ...levels].map((level) => (
              <Button
                type={active === level ? "default" : "text"}
                size="small"
                key={level}
                aria-pressed={active === level}
                onClick={() => setFilter(level)}
              >
                {level || t("example_all")} ·{" "}
                {level
                  ? rows.filter((row) => row.current.level === level).length
                  : rows.length}
              </Button>
            ))}
        </Space>
        <Checkbox
          checked={!!checked && checked === selectable.length}
          indeterminate={!!checked && checked < selectable.length}
          disabled={disabled || !selectable.length}
          onChange={(e) =>
            selectable.forEach((row) => row.select(e.target.checked))
          }
        >
          {t("example_select")}
        </Checkbox>
      </div>
      {shown.map((row) => {
        const { index, current, version, duplicate, invalid, data } = row;
        const label = current.text;
        return (
          <div className="example-row" key={index}>
            <div className="example-line">
              <Checkbox
                aria-label={label}
                disabled={disabled || !row.selectable}
                checked={row.selected}
                onChange={(e) => row.select(e.target.checked)}
              />
              <Tag>{current.level}</Tag>
              <Sentence value={current} highlight={highlight} />
              <Space size={4} wrap className="example-actions">
                {invalid ? (
                  <Tag color="error">{t("example_invalid")}</Tag>
                ) : duplicate ? (
                  <Tag>
                    {t(
                      duplicate === "existing"
                        ? "example_existing"
                        : "example_batch"
                    )}
                  </Tag>
                ) : null}
                {data.editing ? (
                  <Tag color="warning">{t("review_editing")}</Tag>
                ) : (
                  version && (
                    <Tag color="processing">
                      {t(
                        version.kind === "manual"
                          ? "review_manual"
                          : "review_ai"
                      )}
                    </Tag>
                  )
                )}
                {version &&
                  !data.editing &&
                  !data.pending &&
                  !data.proposal && (
                    <Button
                      type="link"
                      size="small"
                      disabled={disabled}
                      onClick={row.undo}
                    >
                      {t("example_undo")}
                    </Button>
                  )}
                {data.versions.length > 1 &&
                  !data.editing &&
                  !data.pending &&
                  !data.proposal && (
                    <Button
                      type="link"
                      size="small"
                      disabled={disabled}
                      onClick={row.restore}
                    >
                      {t("example_restore")}
                    </Button>
                  )}
                {data.proposal && (
                  <Tag color="warning">{t("review_pending")}</Tag>
                )}
                {row.askAvailable &&
                  !data.editing &&
                  (!duplicate || version || data.proposal || data.pending) && (
                    <Button
                      size="small"
                      type="link"
                      icon={<Sparkles />}
                      disabled={
                        disabled ||
                        (!row.canAsk && !data.pending && !data.proposal)
                      }
                      onClick={row.toggle}
                      aria-expanded={row.active}
                      aria-label={t("review_ask_row", { label })}
                    >
                      {data.pending
                        ? t("review_answering")
                        : row.active
                          ? editor("collapse")
                          : data.turns?.length
                            ? t("review_turns", { count: data.turns.length })
                            : t("review_ask")}
                    </Button>
                  )}
                {!data.pending &&
                  !data.proposal &&
                  (!duplicate || version || data.editing) && (
                    <Button
                      type="link"
                      size="small"
                      disabled={disabled}
                      aria-label={t("review_edit_row", { label })}
                      onClick={row.edit}
                    >
                      {editor("panel_edit")}
                    </Button>
                  )}
              </Space>
            </div>
            {version?.checkTranslation &&
              row.selected &&
              !data.editing &&
              !data.pending &&
              !data.proposal && (
                <Alert
                  type="warning"
                  title={t("example_recheck")}
                  action={
                    <Button
                      size="small"
                      disabled={disabled}
                      onClick={row.checked}
                    >
                      {t("example_checked")}
                    </Button>
                  }
                />
              )}
            {version && (
              <details className="example-original">
                <summary>{t("example_original")}</summary>
                <div className="example-line">
                  <Tag>{row.original.level}</Tag>
                  <Sentence value={row.original} />
                </div>
              </details>
            )}
            {row.active && !data.editing && (
              <ExampleConversation row={row} disabled={disabled} />
            )}
            {row.active && data.editing && (
              <ExampleEditor row={row} disabled={disabled} />
            )}
          </div>
        );
      })}
    </Card>
  );
}

export function ExamplePreview({
  review,
  context,
  error,
  confirm
}: {
  review: ExampleReview;
  context: string;
  error: string;
  confirm: () => void;
}) {
  const { t } = useFormGenerationTranslation();
  const { rows, selected, disabled } = review;
  const existing = rows.filter((row) => row.duplicate === "existing");
  const cancel = () => review.showPreview(false);
  return (
    <Modal
      title={t("review_preview")}
      open
      onCancel={cancel}
      width={640}
      footer={
        <Space wrap>
          <Button onClick={cancel}>{t("review_return")}</Button>
          <Button
            type="primary"
            disabled={disabled || !selected.length || !!review.waiting}
            onClick={confirm}
          >
            {t("review_confirm")}
          </Button>
        </Space>
      }
    >
      {error && <Alert type="error" title={error} />}
      <div className="form-apply">
        <strong>{context}</strong>
        <Space wrap>
          <strong>{t("example_added", { count: selected.length })}</strong>
          {t("example_skipped", { count: existing.length })}
          {t("example_omitted", {
            count: rows.length - selected.length - existing.length
          })}
        </Space>
        {[...selected, ...existing].map((row) => (
          <div key={row.index} className="form-apply-row">
            <div className="example-line">
              <Tag>{(row.retained ?? row.current).level}</Tag>
              <Sentence value={row.retained ?? row.current} />
              {row.selected && row.version && (
                <Tag>
                  {t(
                    row.version.kind === "manual"
                      ? "review_manual"
                      : "review_ai"
                  )}
                </Tag>
              )}
              <Tag color={row.selected ? "processing" : "default"}>
                {t(row.selected ? "review_add" : "review_keep")}
              </Tag>
            </div>
          </div>
        ))}
        <Typography.Text type="secondary">
          {t("review_save_hint")}
        </Typography.Text>
      </div>
    </Modal>
  );
}
