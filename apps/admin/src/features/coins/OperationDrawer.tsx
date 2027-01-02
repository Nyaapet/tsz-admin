import { LockKeyholeIcon, ArrowRightIcon } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import type { ManualCoinOperation } from "@tsz/types";
import {
  AccountLabel,
  Change,
  Identifier,
  numberText,
  RecordStatus
} from "./AccountLabel";
import {
  coinSourceLabel,
  formatCoinAmount,
  useCoinTranslation,
  type CoinKey
} from "./i18n";
export function OperationDrawer({
  record: r,
  restricted,
  onReverse,
  onClose,
  busy
}: {
  record: ManualCoinOperation;
  restricted?: CoinKey;
  onReverse: () => void;
  onClose: () => void;
  busy: boolean;
}) {
  const { t } = useCoinTranslation();
  return (
    <Drawer
      open
      rootClassName="coins-drawer"
      size={640}
      title={t("detail_title")}
      onClose={onClose}
      closable={!busy}
      footer={
        !restricted ? (
          <div className="coins-between">
            <span className="coins-muted">
              {t("deduct_note", { amount: formatCoinAmount(r.delta, t) })}
            </span>
            <div className="coins-actions">
              <Button danger onClick={onReverse}>
                {t("manual_reversal")}
              </Button>
            </div>
          </div>
        ) : null
      }
    >
      <div className="coins-detail">
        <div className="coins-between">
          <div>
            <div className="coins-muted">
              {coinSourceLabel(r.source_type, t)} · {t("coins")}
            </div>
            <div className="coins-magnitude">
              <Change value={r.delta} />
            </div>
          </div>
          <RecordStatus row={r} />
        </div>
        <div className="coins-between coins-movement">
          <div>
            <div className="coins-muted">{t("before")}</div>
            <strong>
              {numberText(String(BigInt(r.balance_after) - BigInt(r.delta)))}
            </strong>
          </div>
          <ArrowRightIcon aria-hidden size={18} />
          <div>
            <div className="coins-muted">{t("operation_balance")}</div>
            <strong>{numberText(r.balance_after)}</strong>
          </div>
        </div>
        <dl className="coins-facts">
          <dt>{t("account")}</dt>
          <dd>
            <AccountLabel
              fullId
              id={r.owner_id}
              type={r.owner_type}
              name={r.owner_display_name}
            />
          </dd>
          <dt>{t("actor")}</dt>
          <dd>
            <AccountLabel fullId id={r.actor_id} name={r.actor_display_name} />
          </dd>
          <dt>{t("operation_time")}</dt>
          <dd>{new Date(r.created_at).toLocaleString("zh-CN")}</dd>
        </dl>
        <h3>{t("business")}</h3>
        <dl className="coins-facts">
          <dt>
            {t(r.reverses_operation_id ? "reverse_reason" : "credit_reason")}
          </dt>
          <dd>{r.reason}</dd>
          {!r.reverses_operation_id && (
            <>
              <dt>{t("evidence")}</dt>
              <dd>{r.evidence_ref || t("not_provided")}</dd>
            </>
          )}
          <dt>{t(r.reverses_operation_id ? "original_id" : "event_id")}</dt>
          <dd>
            <Identifier value={r.reverses_operation_id || r.event_id} />
          </dd>
          <dt>{t("record_id")}</dt>
          <dd>
            <Identifier value={r.id} />
          </dd>
          {r.reversed_by_operation_id && (
            <>
              <dt>{t("reversal_id")}</dt>
              <dd>
                <Identifier value={r.reversed_by_operation_id} />
              </dd>
            </>
          )}
        </dl>
        {restricted && (
          <span className="coins-muted coins-inline">
            <LockKeyholeIcon size={15} />
            {t(restricted)}
          </span>
        )}
      </div>
    </Drawer>
  );
}
