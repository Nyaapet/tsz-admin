import { HttpError } from "@tsz/api-client";
import { hasAdminPermission } from "@tsz/shared/auth";
import type {
  AdminProfile,
  CoinAccount,
  ManualCoinOperation,
  ManualCreditRequest,
  ManualReversalRequest
} from "@tsz/types";
import type { CoinKey } from "./i18n";

export type CreditDraft = Pick<
  ManualCreditRequest,
  "category" | "amount" | "event_id" | "reason" | "evidence_ref"
>;
export const initialCredit: CreditDraft = {
  category: "purchase",
  amount: "",
  event_id: "",
  reason: "",
  evidence_ref: ""
};
export const hasDraft = (d: CreditDraft) =>
  Boolean(
    d.amount ||
    d.reason ||
    d.event_id ||
    d.evidence_ref ||
    d.category !== "purchase"
  );
export type Intent =
  | { kind: "credit"; account: CoinAccount; body: ManualCreditRequest }
  | {
      kind: "reverse";
      record: ManualCoinOperation;
      body: ManualReversalRequest;
    };
export const ownerOf = (intent: Intent) =>
  intent.kind === "credit" ? intent.account : intent.record;
export function targetRestriction(
  profile: AdminProfile,
  target: Pick<CoinAccount, "owner_type" | "owner_id">
): CoinKey | undefined {
  if (target.owner_type === "admin") {
    if (target.owner_id === profile.id) return "self";
    if (profile.role !== "super_admin") return "admin_only";
  }
}
export function creditRestriction(
  profile: AdminProfile,
  row: CoinAccount
): CoinKey | undefined {
  const restriction = targetRestriction(profile, row);
  if (restriction) return restriction;
  if (row.status !== "open")
    return row.status === "closed" ? "closed" : "suspended";
  if (row.account_status !== "active") return "coin_account_unavailable";
  if (!hasAdminPermission(profile, "coins.credit")) return "no_credit";
}
export function reverseRestriction(
  profile: AdminProfile,
  row: ManualCoinOperation
): CoinKey | undefined {
  if (row.reverses_operation_id) return "deducted_note";
  if (row.reversed_by_operation_id) return "already";
  if (
    !["manual_reward", "manual_purchase"].includes(row.source_type) ||
    !validAmount(row.delta)
  )
    return "coin_reversal_invalid";
  return (
    targetRestriction(profile, row) ??
    (!hasAdminPermission(profile, "coins.reverse") ? "no_reverse" : undefined)
  );
}
const max = 9223372036854775807n;
export function validAmount(value: string) {
  return /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= max;
}
export function expectedBalance(balance: string, value: string) {
  if (!validAmount(value)) return;
  const result = BigInt(balance) + BigInt(value);
  return result <= max ? String(result) : undefined;
}
export function isUncertain(e: unknown) {
  return (
    !(e instanceof HttpError) ||
    e.status >= 500 ||
    e.status === 408 ||
    e.status === 0
  );
}
export function isForbidden(e: unknown) {
  return e instanceof HttpError && e.status === 403;
}
export function creditErrors(d: CreditDraft, balance: string) {
  const errors: Partial<Record<keyof CreditDraft, CoinKey>> = {};
  if (!validAmount(d.amount)) errors.amount = "coin_invalid_amount";
  else if (!expectedBalance(balance, d.amount)) errors.amount = "overflow";
  if (!d.event_id.trim()) errors.event_id = "event_required";
  if (!d.reason.trim()) errors.reason = "reason_required";
  return errors;
}
