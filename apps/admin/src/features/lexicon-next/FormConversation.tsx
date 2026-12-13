import { useFormGenerationTranslation } from "./formGenerationMessages";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { Alert, Button, Space, Tag, Typography } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { useLayoutEffect, useRef } from "react";
import { ArrowRight, Send, Sparkles, X } from "lucide-react";
import type { FormField } from "@tsz/types";
import type { ReviewRow } from "./useFormReview";

export function ReviewActions({
  row,
  label
}: {
  row: ReviewRow;
  label: string;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { data, disabled } = row;
  return (
    <Space size={4}>
      <Button
        type="link"
        size="small"
        disabled={disabled}
        icon={<Sparkles />}
        aria-label={t("review_ask_row", { label })}
        aria-expanded={!!row.active}
        onClick={() => (row.active && !data.editing ? row.close() : row.open())}
      >
        {row.active && !data.editing
          ? editor("collapse")
          : data.turns.length
            ? t("review_turns", { count: data.turns.length })
            : t("review_ask")}
      </Button>
      <Button
        type="link"
        size="small"
        disabled={disabled}
        aria-label={t("review_edit_row", { label })}
        onClick={row.edit}
      >
        {editor("panel_edit")}
      </Button>
    </Space>
  );
}

export function ReviewStatus({ row }: { row: ReviewRow }) {
  const { t } = useFormGenerationTranslation();
  const { data } = row;
  if (data.pending)
    return <Tag color="processing">{t("review_answering")}</Tag>;
  if (data.editing || data.proposal)
    return (
      <Tag color="warning">
        {t(data.editing ? "review_editing" : "review_pending")}
      </Tag>
    );
  const version = data.versions.at(-1);
  return version ? (
    <Tag color="processing">
      {t(version.kind === "manual" ? "review_manual" : "review_ai")}
    </Tag>
  ) : null;
}

export function FormConversation({
  row,
  label
}: {
  row: ReviewRow;
  label: string;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  function fieldName({ field, dialect }: FormField) {
    return field === "spelling"
      ? editor(dialect === "uk" ? "british_spelling" : "american_spelling")
      : t(dialect === "uk" ? "review_uk_ipa" : "review_us_ipa");
  }
  const { active, data, disabled, current } = row;
  const thread = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const editingNow = !!data.editing;
  useLayoutEffect(() => {
    if (active) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [active, editingNow, data.turns.length]);
  useLayoutEffect(() => {
    const view = thread.current;
    if (view) view.scrollTop = view.scrollHeight;
  }, [data.turns.length, active]);
  if (!active) return null;
  const { editing, proposal, pending } = data;
  const scope = active.scope;
  const latestProposal = [...data.turns]
    .reverse()
    .find((turn) => turn.response.result_type === "proposal");
  const diff = latestProposal?.response.changes;
  return (
    <div
      ref={panel}
      className="form-review"
      role="region"
      aria-label={t("review_region", { label })}
    >
      <div className="form-review-header">
        <Space wrap>
          <strong>
            {label} · {scope ? fieldName(scope) : current.uk.spelling}
          </strong>
          {data.versions.length > 0 && (
            <>
              <Button
                size="small"
                type="link"
                disabled={disabled}
                onClick={row.undo}
              >
                {editor("panel_undo")}
              </Button>
              <Button
                size="small"
                type="link"
                disabled={disabled}
                onClick={row.restore}
              >
                {t("review_restore_row")}
              </Button>
            </>
          )}
        </Space>
        <Button
          type="text"
          size="small"
          aria-label={t("review_collapse")}
          icon={<X />}
          onClick={row.close}
        />
      </div>
      {editing ? (
        <>
          <div className="form-review-fields">
            {(["uk", "us"] as const).flatMap((dialect) =>
              (["spelling", "dict_phonetic"] as const).map((field) => {
                const name = fieldName({ field, dialect });
                return (
                  <label key={name}>
                    {name}
                    <Input
                      aria-label={name}
                      disabled={disabled}
                      maxLength={field === "spelling" ? 100 : 200}
                      value={editing[dialect][field]}
                      onChange={(e) =>
                        row.update({
                          editing: {
                            ...editing,
                            [dialect]: {
                              ...editing[dialect],
                              [field]: e.target.value
                            }
                          },
                          error: undefined
                        })
                      }
                    />
                  </label>
                );
              })
            )}
          </div>
          <Space className="form-review-buttons">
            <Button
              size="small"
              onClick={() =>
                row.update({ editing: undefined, error: undefined })
              }
            >
              {t("review_cancel_edit")}
            </Button>
            <Button
              size="small"
              disabled={disabled}
              type="primary"
              onClick={() => row.apply(editing, "manual")}
            >
              {t("review_apply_edit")}
            </Button>
          </Space>
        </>
      ) : (
        <>
          {row.configured && (
            <details>
              <summary>{t("review_original")}</summary>
              <div>
                {editor("dialect_uk")}　{row.original.uk.spelling}　
                {row.original.uk.dict_phonetic}
              </div>
              <div>
                {editor("dialect_us")}　{row.original.us.spelling}　
                {row.original.us.dict_phonetic}
              </div>
              <Button
                size="small"
                disabled={disabled || !!pending}
                onClick={() =>
                  row.update({ editing: row.original, error: undefined })
                }
              >
                {t("review_edit_original")}
              </Button>
            </details>
          )}
          <div
            ref={thread}
            className="form-review-thread"
            role="log"
            aria-label={t("review_history")}
          >
            {data.turns.map(({ question, response }) => (
              <div className="form-review-turn" key={response.request_id}>
                <Typography.Text type="secondary">{question}</Typography.Text>
                <div>
                  {response.result_type === "insufficient_evidence" && (
                    <Tag color="warning">{t("review_evidence")}</Tag>
                  )}
                  {response.answer}
                </div>
                {response.sources.length > 0 && (
                  <details>
                    <summary>
                      {t("review_sources", { count: response.sources.length })}
                    </summary>
                    {response.sources.map((s, index) => (
                      <p key={index}>
                        {s.source} · {s.locator}
                        <br />
                        {s.excerpt}
                      </p>
                    ))}
                  </details>
                )}
                {response.changes.length > 0 &&
                  (!proposal || response !== latestProposal?.response) && (
                    <Typography.Text type="secondary">
                      {response.changes
                        .map((c) => fieldName(c) + " → " + c.after)
                        .join(" · ")}
                    </Typography.Text>
                  )}
              </div>
            ))}
            {pending && (
              <div role="status">
                {t("review_checking", {
                  label: scope ? fieldName(scope) : label
                })}
              </div>
            )}
          </div>
          {proposal && (
            <div className="form-review-diff">
              <strong>{t("review_suggest", { label })}</strong>
              {diff?.map((c) => (
                <div key={fieldName(c)} className="form-review-change">
                  <span>{fieldName(c)}</span>
                  <del>{c.before || t("review_empty")}</del>
                  <ArrowRight size={15} aria-hidden="true" />
                  <strong>{c.after}</strong>
                </div>
              ))}
              <Space wrap className="form-review-buttons">
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  onClick={() =>
                    row.update({ proposal: undefined, error: undefined })
                  }
                >
                  {t("review_discard")}
                </Button>
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  onClick={() =>
                    row.update({ editing: proposal, error: undefined })
                  }
                >
                  {t("review_edit_proposal")}
                </Button>
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  type="primary"
                  onClick={() => row.apply(proposal, "ai")}
                >
                  {t("review_accept")}
                </Button>
              </Space>
            </div>
          )}
          <Space wrap size={4} className="form-review-quick">
            {[
              t("review_explain"),
              t("review_dictionary"),
              t("review_sound"),
              t("review_regenerate")
            ].map((action) => (
              <Button
                key={action}
                size="small"
                disabled={!row.canAsk || !!pending}
                onClick={() => void row.send(action)}
              >
                {action}
              </Button>
            ))}
          </Space>
          <div className="form-review-compose">
            <Input.TextArea
              aria-label={t("review_input")}
              autoFocus
              onKeyDown={(e) => {
                if (
                  e.key !== "Enter" ||
                  e.shiftKey ||
                  e.nativeEvent.isComposing ||
                  e.keyCode === 229
                )
                  return;
                e.preventDefault();
                if (!e.repeat && !pending && row.canAsk)
                  void row.send(data.question);
              }}
              autoSize={{ minRows: 1, maxRows: 5 }}
              maxLength={2000}
              disabled={disabled || !!pending}
              value={data.question}
              placeholder={
                proposal
                  ? t("review_follow_up")
                  : t("review_prompt", {
                      label: scope ? fieldName(scope) : label
                    })
              }
              onChange={(e) => row.update({ question: e.target.value })}
            />
            {pending ? (
              <Button onClick={row.stop}>{editor("assistant_stop")}</Button>
            ) : (
              <Button
                icon={<Send />}
                type={proposal ? undefined : "primary"}
                disabled={!row.canAsk || !data.question.trim()}
                onClick={() => void row.send(data.question)}
              >
                {editor("assistant_send")}
              </Button>
            )}
          </div>
        </>
      )}
      {data.error && <Alert type="error" title={t(data.error)} />}
    </div>
  );
}
