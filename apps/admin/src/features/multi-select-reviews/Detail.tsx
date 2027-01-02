import { useReloadProtection } from "@tsz/shared/recovery";
import { useState } from "react";
import type {
  PrivateReview,
  ReviewWorkspace,
  ReviewSummary,
  WithdrawalScope
} from "@tsz/types";
import { Alert, Button, PageHeader, Tag } from "@nyaapet/ui/admin/display";
import { SplitPane } from "@nyaapet/ui/admin/controls";
import { Form, Select, Checkbox } from "@nyaapet/ui/admin/forms";
import { App } from "@nyaapet/ui/admin/overlays";
import { useReviewText } from "./i18n";
import { Failure, useReviewAction, type Done } from "./actions";
import { Evidence, Note, Rationale, Section } from "./Material";

const colors = {
  draft: "warning",
  submitted: "warning",
  approved: "success",
  published: "success",
  returned: "error",
  withdrawn: "default",
  superseded: "default"
} as const;
export function Status({ state }: { state: PrivateReview["state"] }) {
  const { t } = useReviewText();
  return <Tag color={colors[state]}>{t(state)}</Tag>;
}

function blocks(other: ReviewSummary, record: PrivateReview) {
  const a = other.selection,
    b = record.material.selection;
  if (
    !other.blocked ||
    a.structure_id !== b.structure_id ||
    a.target_entry_id !== b.target_entry_id
  )
    return false;
  return (
    other.blocked === "structure" ||
    a.distractor_definition_ids.every((id) =>
      b.distractor_definition_ids.includes(id)
    )
  );
}

export function Detail({
  record,
  workspace,
  batch,
  back,
  done,
  copy,
  refresh,
  refreshing,
  preferred,
  setPreferred
}: {
  record: PrivateReview;
  workspace: ReviewWorkspace;
  batch: string;
  back: () => void;
  done: Done;
  copy: () => void;
  refresh: () => void;
  refreshing: boolean;
  preferred?: string;
  setPreferred: (id?: string) => void;
}) {
  const { t } = useReviewText();
  const { modal } = App.useApp();
  const [reviewer, setReviewer] = useState<string | undefined>(preferred);
  const [dispute, setDispute] = useState<string>();
  const [resolve, setResolve] = useState(false);
  const [comment, setComment] = useState("");
  const [checked, setChecked] = useState<number[]>([]);
  const [scope, setScope] = useState<WithdrawalScope>(
    record.can_escalate_withdrawal ? "combination" : "ordinary"
  );
  const [reason, setReason] = useState("");
  const [unblock, setUnblock] = useState<string[]>([]);
  const action = useReviewAction(batch, done);
  const { id, state, revision, material, proposal } = record;
  const { owner, reviewers, items } = workspace;
  const current = items.find((item) => item.id === id);
  const reviewing = !owner && state === "submitted";
  const matches =
    state === "approved" ? items.filter((o) => blocks(o, record)) : [];
  const occupied =
    state === "approved" &&
    items.some(
      (o) =>
        o.state === "published" &&
        o.selection.structure_id === material.selection.structure_id &&
        o.selection.target_entry_id === material.selection.target_entry_id
    );
  const canWithdraw =
    owner &&
    (["submitted", "approved", "published", "draft"].includes(state) ||
      record.can_escalate_withdrawal);
  const canCopy = owner && ["returned", "withdrawn", "draft"].includes(state);
  const submitReviewer = reviewers.find((r) => r.id === reviewer);
  function publish() {
    modal.confirm({
      title: t("publish"),
      content: t("confirm_publish"),
      okText: t("publish"),
      cancelText: t("cancel"),
      onOk: () =>
        action.submit({
          action: "publish",
          ...(current?.disputed ? { clear_disputes: true } : {}),
          id,
          revision,
          ...(matches.length
            ? { clear_blocks: matches.map((block) => block.id) }
            : {})
        })
    });
  }
  function withdraw() {
    modal.confirm({
      title: t("withdraw"),
      content:
        state === "published" || record.can_escalate_withdrawal
          ? t(scope)
          : t("withdraw_unsent"),
      okText: t("withdraw"),
      cancelText: t("cancel"),
      okButtonProps: { danger: true },
      onOk: () =>
        action.submit({
          action: "withdraw",
          id,
          revision,
          scope,
          reason: reason.trim()
        })
    });
  }
  function leave() {
    if (!comment && !checked.length && !reason) return back();
    modal.confirm({
      title: t("discard"),
      content: t("discard_text"),
      okText: t("discard"),
      cancelText: t("cancel"),
      okButtonProps: { danger: true },
      onOk: back
    });
  }
  const pending = action.busy;
  useReloadProtection(
    "question-review",
    pending
      ? "saving"
      : comment.trim() || checked.length || reason.trim()
        ? "dirty"
        : "clean"
  );
  return (
    <>
      <PageHeader
        title={material.prompt}
        actions={
          <>
            <Button disabled={pending} onClick={leave}>
              {t("back")}
            </Button>
            {owner && state === "submitted" && !reason && (
              <Button disabled={pending} loading={refreshing} onClick={refresh}>
                {t("refresh")}
              </Button>
            )}
            {canCopy && (
              <Button disabled={pending} onClick={copy}>
                {t("new_version")}
              </Button>
            )}
            {owner && state === "draft" && (
              <Button
                type="primary"
                loading={pending}
                disabled={!submitReviewer}
                onClick={() =>
                  submitReviewer &&
                  action.submit({
                    action: "submit",
                    id,
                    revision,
                    reviewer_id: submitReviewer.id
                  })
                }
              >
                {t("send")}
              </Button>
            )}
            {reviewing && (
              <>
                <Button
                  disabled={pending || !comment.trim()}
                  onClick={() =>
                    action.submit({
                      action: "return",
                      ...(dispute ? { dispute_definition_id: dispute } : {}),
                      id,
                      revision,
                      comment: comment.trim()
                    })
                  }
                >
                  {t("return")}
                </Button>
                <Button
                  type="primary"
                  disabled={
                    !!dispute || !comment.trim() || checked.length !== 4
                  }
                  loading={pending}
                  onClick={() =>
                    action.submit({
                      action: "approve",
                      id,
                      revision,
                      material_hash: record.material_hash,
                      confirmed_pairs: proposal.pairs,
                      comment: comment.trim()
                    })
                  }
                >
                  {t(items.length > 1 ? "next" : "approve")}
                </Button>
              </>
            )}
            {owner && state === "approved" && (
              <Button
                type="primary"
                disabled={
                  occupied ||
                  matches.some((block) => !unblock.includes(block.id)) ||
                  (!!current?.disputed && !resolve)
                }
                loading={pending}
                onClick={publish}
              >
                {t("publish")}
              </Button>
            )}
          </>
        }
      >
        <Status state={state} /> {t("profile")} · {t("batch", { run: batch })}{" "}
        {current?.reviewer_name &&
          " · " + t("reviewer") + " " + current.reviewer_name}
      </PageHeader>
      {action.error && (
        <Failure error={action.error} retry={action.retry} refresh={refresh} />
      )}
      {current?.disputed && (
        <Alert
          type="warning"
          title={t("dispute_notice")}
          description={
            state === "approved" && owner ? (
              <Checkbox
                checked={resolve}
                disabled={pending}
                onChange={(e) => {
                  action.reset();
                  setResolve(e.target.checked);
                }}
              >
                {t("resolve")}
              </Checkbox>
            ) : undefined
          }
        />
      )}
      {occupied && <Alert type="warning" title={t("release_conflict")} />}
      {record.withdrawal_reason && (
        <Alert
          type="warning"
          title={t("reason")}
          description={record.withdrawal_reason}
        />
      )}
      {current?.blocked && (
        <Alert
          type="warning"
          title={t("stopped")}
          description={t(current.blocked)}
        />
      )}
      {matches.map((block) => (
        <Alert
          key={block.id}
          type="warning"
          title={t("stopped")}
          description={
            <Checkbox
              checked={unblock.includes(block.id)}
              disabled={pending}
              onChange={(e) => {
                action.reset();
                setUnblock((prior) =>
                  e.target.checked
                    ? [...prior, block.id]
                    : prior.filter((id) => id !== block.id)
                );
              }}
            >
              {t("unblock", {
                date: new Date(block.created_at).toLocaleString(),
                scope: t(block.blocked ?? "ordinary")
              })}
            </Checkbox>
          }
        />
      ))}
      <Form
        layout="vertical"
        colon={false}

        disabled={pending}
      >
        <SplitPane
          className="msr-layout"
          align="start"
          side="end"
          aside={<Evidence sheet={material} />}
        >
          <div className="msr-stack">
            {owner && state === "draft" && (
              <Section id="msr-submit" title={t("send")}>
                {reviewers.length ? (
                  <Form.Item label={t("reviewer")} required>
                    <Select<string>
                      aria-label={t("reviewer")}
                      value={reviewer}
                      placeholder={t("pick")}
                      onChange={(v) => {
                        action.reset();
                        setReviewer(v);
                        if (preferred) setPreferred(v);
                      }}
                      options={reviewers.map((r) => ({
                        value: r.id,
                        label:
                          r.display_name +
                          (reviewers.some(
                            (x) =>
                              x.id !== r.id && x.display_name === r.display_name
                          )
                            ? " · " + r.id.slice(-6)
                            : "")
                      }))}
                    />
                  </Form.Item>
                ) : (
                  <Alert type="warning" title={t("no_reviewer")} />
                )}
                {!!submitReviewer && (
                  <Checkbox
                    checked={!!preferred}
                    disabled={pending}
                    onChange={(e) =>
                      setPreferred(e.target.checked ? reviewer : undefined)
                    }
                  >
                    {t("reuse_reviewer")}
                  </Checkbox>
                )}
              </Section>
            )}
            {record.review_comment && (
              <Alert
                type={state === "returned" ? "warning" : "info"}
                title={t("comment")}
                description={record.review_comment}
              />
            )}
            <Rationale
              changes={record.changes}
              sheet={material}
              proposal={proposal}
              disabled={pending}
              checked={reviewing ? checked : undefined}
              toggle={
                reviewing
                  ? (i) => {
                      action.reset();
                      setChecked((prev) =>
                        prev.includes(i)
                          ? prev.filter((n) => n !== i)
                          : [...prev, i]
                      );
                    }
                  : undefined
              }
            />
            {reviewing && (
              <Section id="msr-verdict" title={t("review")}>
                <p className="msr-muted">{t("comment_hint")}</p>
                {workspace.recommendations_enabled && (
                  <Form.Item label={t("review_dispute")}>
                    <Select<string>
                      allowClear
                      aria-label={t("review_dispute")}
                      value={dispute}
                      options={material.distractors.map((o) => ({
                        label: o.spelling + " · " + o.definition,
                        value: o.source.definition_id
                      }))}
                      onChange={(v) => {
                        action.reset();
                        setDispute(v);
                      }}
                    />
                  </Form.Item>
                )}
                {dispute && <Alert type="warning" title={t("concern")} />}
                <Note
                  label={t("comment")}
                  value={comment}
                  onChange={(v) => {
                    action.reset();
                    setComment(v);
                  }}
                  disabled={pending}
                />
              </Section>
            )}
            {canWithdraw && (
              <Section id="msr-withdraw" title={t("withdrawn_label")}>
                {(state === "published" || record.can_escalate_withdrawal) && (
                  <Form.Item label={t("scope")}>
                    <Select<WithdrawalScope>
                      aria-label={t("scope")}
                      value={scope}
                      onChange={(v) => {
                        action.reset();
                        setScope(v);
                      }}
                      options={(
                        ["ordinary", "combination", "structure"] as const
                      )
                        .filter(
                          (value) =>
                            value !== "ordinary" ||
                            !record.can_escalate_withdrawal
                        )
                        .map((value) => ({ value, label: t(value) }))}
                    />
                  </Form.Item>
                )}
                <Note
                  label={t("reason")}
                  value={reason}
                  onChange={(v) => {
                    action.reset();
                    setReason(v);
                  }}
                  disabled={pending}
                />
                <Button
                  danger
                  disabled={!reason.trim() || pending}
                  onClick={withdraw}
                >
                  {t("withdraw")}
                </Button>
              </Section>
            )}
          </div>
        </SplitPane>
      </Form>
    </>
  );
}
