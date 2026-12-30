import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/auth";
import { type Intent, type CreditDraft, isUncertain } from "./model";
import type {
  CoinOperationsQuery,
  CoinAccount,
  ManualCoinOperation
} from "@tsz/types";

export interface PendingCheck {
  intent: Intent;
  error: unknown;
  filters: CoinOperationsQuery;
}
export function useCoinSubmission(onSaved: (intent: Intent) => void) {
  const client = useQueryClient();
  const [intent, setIntent] = useState<Intent>();
  const [error, setError] = useState<unknown>();
  const [resumed, setResumed] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [pending, hold] = useState<PendingCheck[]>([]);
  const [reason, setReason] = useState("");
  const previous = useRef<{ fingerprint: string; key: string } | null>(null);
  function key(value: object) {
    const fingerprint = JSON.stringify(value);
    if (previous.current?.fingerprint !== fingerprint)
      previous.current = { fingerprint, key: crypto.randomUUID() };
    return previous.current.key;
  }
  function credit(account: CoinAccount, draft: CreditDraft) {
    const body = {
      owner_type: account.owner_type,
      owner_id: account.owner_id,
      category: draft.category,
      amount: draft.amount,
      event_id: draft.event_id.trim(),
      reason: draft.reason.trim(),
      evidence_ref: draft.evidence_ref?.trim() || null
    };
    setError(undefined);
    setIntent({
      kind: "credit",
      account,
      body: { ...body, idempotency_key: key(body) }
    });
  }
  function reverse(record: ManualCoinOperation) {
    setError(undefined);
    setIntent({
      kind: "reverse",
      record,
      body: {
        reason,
        idempotency_key: key({ id: record.id, reason: reason.trim() })
      }
    });
  }
  function editReason(value: string) {
    if (sending.current || intent?.kind !== "reverse" || error !== undefined)
      return;
    setReason(value);
    setIntent({ ...intent, body: { ...intent.body, reason: value } });
  }
  const close = useCallback(() => {
    if (sending.current) return;
    setIntent(undefined);
    setResumed(false);
    setError(undefined);
  }, []);
  function lookup(filters: CoinOperationsQuery) {
    if (sending.current || !intent) return;
    if (isUncertain(error))
      hold((items) => [...items, { intent, error, filters }]);
    close();
  }
  function resume(check: PendingCheck) {
    setResumed(true);
    setError(check.error);
    setIntent(check.intent);
    hold((items) => items.filter((item) => item !== check));
  }
  async function submit() {
    if (
      !intent ||
      sending.current ||
      !intent.body.reason.trim() ||
      (error !== undefined && !isUncertain(error))
    )
      return;
    sending.current = true;
    setBusy(true);
    try {
      try {
        if (intent.kind === "credit")
          await api.coinManagement.credit(intent.body);
        else {
          const reason = intent.body.reason.trim();
          // 回查期间可能已处理过其他业务，超时重试始终复用原请求。
          const body =
            error !== undefined
              ? intent.body
              : {
                  reason,
                  idempotency_key: key({ id: intent.record.id, reason })
                };
          setIntent({ ...intent, body });
          await api.coinManagement.reverse(intent.record.id, body);
        }
      } catch (e) {
        setError(e ?? new Error());
        return;
      }
      // 首次读取还没有缓存时，直接失效会复用写入前的在途请求。
      const roots = ["admin-coins", "my-coins"].map((key) => ({
        queryKey: [key]
      }));
      await Promise.all(roots.map((filter) => client.cancelQueries(filter)));
      previous.current = null;
      setResumed(false);
      setReason("");
      setIntent(undefined);
      setError(undefined);
      onSaved(intent);
      await Promise.all(
        roots.map((filter) => client.invalidateQueries(filter))
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return {
    intent,
    error,
    busy,
    pending,
    resumed,
    reason,
    setReason,
    credit,
    reverse,
    editReason,
    lookup,
    resume,
    close,
    submit
  };
}
