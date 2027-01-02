import { HttpError } from "@tsz/api-client";
import { Alert, Button } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { Modal, pendingModalProps } from "@nyaapet/ui/admin/overlays";
import {
  CoinError,
  coinSourceLabel,
  formatCoinAmount,
  useCoinTranslation
} from "./i18n";
import {
  type Intent,
  expectedBalance,
  isUncertain,
  isForbidden
} from "./model";
import { Change } from "./AccountLabel";

export function CoinConfirmation({
  intent,
  missingDetail,
  busy,
  error,
  onConfirm,
  onBack,
  onCheck,
  editReason
}: {
  intent: Intent;
  missingDetail: boolean;
  busy: boolean;
  error?: unknown;
  onConfirm: () => void;
  onBack: () => void;
  onCheck: () => void;
  editReason: (reason: string) => void;
}) {
  const { t } = useCoinTranslation();
  const credit = intent.kind === "credit" ? intent : undefined;
  const r = intent.kind === "reverse" ? intent.record : undefined;
  const owner = credit?.account ?? r!;
  const reason = intent.body.reason;
  const unknown = error !== undefined && isUncertain(error);
  const known = error !== undefined && !unknown;
  const code = error instanceof HttpError ? error.code : undefined;
  const history =
    code === "coin_source_conflict" || code === "coin_reversal_invalid";
  const unavailable =
    isForbidden(error) ||
    code === "coin_account_unavailable" ||
    code === "coin_wallet_unavailable";
  const action = history
    ? t("check")
    : unavailable
      ? t("return_list")
      : known
        ? t(r ? (missingDetail ? "return_list" : "return_detail") : "back")
        : unknown
          ? t("retry_same")
          : t(r ? "confirm_reverse" : "confirm_credit");
  const delta = credit ? credit.body.amount : "-" + r!.delta;
  const name = credit ? credit.account.display_name : r?.owner_display_name;
  return (
    <Modal
      open
      centered
      className="coins-confirm"
      width={480}
      title={t(credit ? "confirm_credit_title" : "confirm_reverse_title")}
      {...pendingModalProps(busy)}
      mask={{ closable: false }}
      okText={action}
      onOk={known ? (history ? onCheck : onBack) : onConfirm}
      onCancel={unknown ? onCheck : onBack}
      okButtonProps={{
        danger: !!r && !known && !unknown,
        disabled: busy || (!known && !!r && !reason.trim())
      }}
      cancelButtonProps={{ disabled: busy }}
      cancelText={t(credit ? "back" : "cancel")}
      footer={
        known
          ? (_, { OkBtn }) => <OkBtn />
          : unknown
            ? (_, { OkBtn }) => (
                <>
                  <Button onClick={onCheck} disabled={busy}>
                    {t("check")}
                  </Button>
                  <OkBtn />
                </>
              )
            : undefined
      }
    >
      <strong className="coins-name">{name || t("account_missing")}</strong>
      <div className="coins-inline coins-muted">
        <span>{t(owner.owner_type)}</span>
        <span>{owner.owner_id}</span>
      </div>
      <div className="coins-between coins-movement">
        <span>
          {credit
            ? t(
                credit.body.category === "purchase"
                  ? "manual_purchase"
                  : "manual_reward"
              )
            : t("deduct_amount")}
        </span>
        <strong>
          <Change value={delta} />{" "}
          {t(delta === "1" || delta === "-1" ? "unit_one" : "unit_other")}
        </strong>
      </div>
      <dl className="coins-facts">
        {credit && (
          <>
            <dt>{t("expected")}</dt>
            <dd>
              {formatCoinAmount(
                expectedBalance(credit.account.balance, credit.body.amount)!,
                t
              )}
            </dd>
            <dt>{t("event_id")}</dt>
            <dd>{credit.body.event_id}</dd>
            <dt>{t("credit_reason")}</dt>
            <dd>{reason}</dd>
            <dt>{t("evidence")}</dt>
            <dd>{credit.body.evidence_ref || t("not_provided")}</dd>
          </>
        )}
        {r && (
          <>
            <dt>{t("credit_type")}</dt>
            <dd>{coinSourceLabel(r.source_type, t)}</dd>
            <dt>{t("event_id")}</dt>
            <dd>{r.event_id}</dd>
            <dt>{t("original")}</dt>
            <dd>{r.id}</dd>
          </>
        )}
      </dl>
      {r && (
        <div className="coins-field">
          <label htmlFor="coin-reason">
            {t("reverse_reason")}
            <small aria-hidden>{reason.length} / 1000</small>
          </label>
          <Input.TextArea
            id="coin-reason"
            aria-label={t("reverse_reason")}
            aria-required
            rows={3}
            maxLength={1000}
            value={reason}
            disabled={busy || known || unknown}
            placeholder={t("reverse_placeholder")}
            onChange={(e) => editReason(e.target.value)}
          />
        </div>
      )}
      <p className="coins-muted">
        {t(
          r
            ? "reverse_warning"
            : credit?.body.category === "purchase"
              ? "credit_warning"
              : "reward_warning"
        )}
      </p>
      {error !== undefined && (
        <Alert
          showIcon
          type={unknown ? "warning" : "error"}
          title={<CoinError error={error} />}
        />
      )}
    </Modal>
  );
}
