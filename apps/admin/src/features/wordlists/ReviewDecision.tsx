import { useId, useRef, useState } from "react";
import { HttpError } from "@tsz/api-client";
import { useReloadProtection } from "@tsz/shared/recovery";
import type { AdminWordlistReview } from "@tsz/types";
import { Alert } from "@nyaapet/ui/admin/display";
import { Input, type TextAreaRef } from "@nyaapet/ui/admin/forms";
import { Modal, pendingModalProps } from "@nyaapet/ui/admin/overlays";
import { api } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";

export interface Decision {
  request: AdminWordlistReview;
  total: number;
  approve: boolean;
}

export function ReviewDecision({
  decision,
  ownerName,
  live,
  canReview,
  reason,
  onReason,
  unconfirmed,
  recheck,
  refreshing,
  onCancel,
  onSuccess,
  onForbidden,
  onUnconfirmed
}: {
  decision: Decision;
  ownerName: string;
  live?: AdminWordlistReview;
  canReview: boolean;
  reason: string;
  onReason: (reason: string) => void;
  unconfirmed: boolean;
  recheck: () => Promise<boolean>;
  refreshing: boolean;
  onCancel: () => void;
  onSuccess: () => Promise<void>;
  onForbidden: () => void;
  onUnconfirmed: () => void;
}) {
  const { t } = useContentTranslation();
  const { request, total, approve } = decision;
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [checked, setChecked] = useState(false);
  const input = useRef<TextAreaRef>(null);
  const inputId = useId();
  const changed =
    !live ||
    live.id !== request.id ||
    live.state !== "pending" ||
    live.submitted_revision !== request.submitted_revision;
  const blocked = !canReview || changed;
  const warning = !canReview
    ? "review_lost"
    : changed
      ? live?.state === "cancelled"
        ? "review_cancelled"
        : "review_request_changed"
      : unconfirmed
        ? "review_uncertain"
        : undefined;
  useReloadProtection(
    "wordlist-review",
    busy ? "saving" : !approve && reason.trim() ? "dirty" : "clean"
  );
  async function confirm() {
    if (busy) return;
    if (blocked) {
      onCancel();
      return;
    }
    if (refreshing) return;
    if (!unconfirmed && !approve && !reason.trim()) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setBusy(true);
    try {
      if (unconfirmed) {
        setChecked(await recheck());
        return;
      }
      await api.wordlists.decision(request.wordlist_id, request.id, {
        expected_revision: request.submitted_revision,
        approve,
        reason: approve ? null : reason.trim()
      });
      await onSuccess();
    } catch (error) {
      if (error instanceof HttpError && error.status === 403) onForbidden();
      else onUnconfirmed();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      centered
      width={480}
      className="wordlists-confirm review-decision"
      title={t(approve ? "confirm_approve" : "reject_wordlist")}
      {...pendingModalProps(busy)}
      onCancel={() => {
        if (!busy) onCancel();
      }}
      onOk={() => void confirm()}
      okText={t(
        !busy && blocked
          ? "review_back"
          : unconfirmed
            ? "review_recheck"
            : approve
              ? "approve_review"
              : "confirm_rejection"
      )}
      okButtonProps={{
        danger: !blocked && !approve && !unconfirmed,
        disabled: (!blocked && refreshing) || busy
      }}
      footer={!busy && blocked ? (_, { OkBtn }) => <OkBtn /> : undefined}
    >
      <div className="wordlists-subject">
        <strong>{request.name}</strong>
        <div>
          <span>{ownerName}</span>
          <span>
            {t("review_version", { version: request.submitted_revision })}
          </span>
          <span>{t("wordlist_entries", { count: total })}</span>
        </div>
      </div>
      {approve ? (
        <p>{t("approve_impact")}</p>
      ) : (
        <div className="review-reason">
          <label htmlFor={inputId}>{t("action_reason")}</label>
          <span>{t("review_required")}</span>
          <Input.TextArea
            id={inputId}
            ref={input}
            rows={4}
            maxLength={1000}
            aria-required
            aria-invalid={invalid}
            aria-describedby={inputId + "-feedback"}
            placeholder={t("review_reason_hint")}
            value={reason}
            disabled={busy}
            readOnly={blocked || unconfirmed}
            status={invalid ? "error" : undefined}
            onChange={(e) => {
              onReason(e.target.value);
              if (e.target.value.trim()) setInvalid(false);
            }}
          />
          <div className="review-limit" id={inputId + "-feedback"}>
            <span role={invalid ? "alert" : undefined}>
              {invalid
                ? t("reject_reason_required")
                : reason.length === 1000
                  ? t("review_limit")
                  : null}
            </span>
            <span>{reason.length} / 1000</span>
          </div>
        </div>
      )}
      {!busy && warning ? (
        <Alert
          showIcon
          type={canReview ? "warning" : "error"}
          title={t(warning)}
        />
      ) : !busy && checked ? (
        <Alert showIcon type="info" title={t("review_checked")} />
      ) : null}
    </Modal>
  );
}
