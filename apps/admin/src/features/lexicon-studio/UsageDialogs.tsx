import { useEffect, useState } from "react";
import { Button, Alert, Skeleton } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { Select } from "@tsz/ui/admin/forms";
import { HttpError } from "@tsz/api-client";
import type {
  NextStudioChatInput,
  NextStudioEstimate,
  NextStudioReceipt
} from "@tsz/types";
import { lexiconStudio } from "@/lib/auth";
import { useStudioT } from "./messages";
import { inputBytes, reportMetrics } from "./usage";

const num = (count: number) => count.toLocaleString();
const percent = (ratio: number) =>
  ratio.toLocaleString(undefined, {
    style: "percent",
    maximumFractionDigits: ratio > 0 && ratio < 0.01 ? 3 : 1
  });
export type EstimateTarget = { label: string; body: NextStudioChatInput };
export function EstimateDialog({
  targets,
  close
}: {
  targets: EstimateTarget[];
  close: () => void;
}) {
  const t = useStudioT();
  const [pos, setPos] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const target = targets[pos]!;
  const [reply, setReply] = useState<NextStudioEstimate>();
  const [problem, setProblem] = useState<
    "contextLimit" | "estimateFailed" | "invalidRequest"
  >();
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      lexiconStudio.scale
        .estimate(target.body, abort.signal)
        .then((result) => {
          if (!abort.signal.aborted) setReply(result);
        })
        .catch((error) => {
          if (!abort.signal.aborted)
            setProblem(
              error instanceof HttpError && error.meta?.code === "context_limit"
                ? "contextLimit"
                : error instanceof HttpError &&
                    [413, 422].includes(error.status)
                  ? "invalidRequest"
                  : "estimateFailed"
            );
        });
    }, 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [target, attempt]);
  return (
    <Modal
      width={480}
      title={t("estimate")}
      open
      onCancel={close}
      footer={<Button onClick={close}>{t("close")}</Button>}
    >
      <div className="studio-usage">
        {targets.length > 1 && (
          <Select
            aria-label={t("estimateWord")}
            value={pos}
            onChange={(n) => {
              if (n !== pos) {
                setPos(n);
                setReply(undefined);
                setProblem(undefined);
              }
            }}
            options={targets.map((target, value) => ({
              label: target.label,
              value
            }))}
          />
        )}
        {problem ? (
          <Alert
            type="error"
            title={t(problem)}
            action={
              <Button
                onClick={() => {
                  setProblem(undefined);
                  setAttempt((n) => n + 1);
                }}
              >
                {t("retry")}
              </Button>
            }
          />
        ) : !reply ? (
          <Skeleton active />
        ) : (
          <>
            <div className="studio-budget">
              <strong>{t("budget")}</strong>
              <span>
                {num(reply.sent_tokens)} / {num(reply.window_tokens)} token ·{" "}
                {percent(reply.sent_tokens / reply.window_tokens)}
              </span>
            </div>
            <dl>
              <dt>{t("beforeCompression")}</dt>
              <dd>{num(reply.input_tokens)} token</dd>
              <dt>{t("fixedBudget")}</dt>
              <dd>{num(reply.fixed_tokens)} token</dd>
              <dt>{t("imageBudget")}</dt>
              <dd>{num(reply.image_tokens)} token</dd>
              <dt>{t("outputBudget")}</dt>
              <dd>{num(reply.output_tokens)} token</dd>
              <dt>{t("bytes")}</dt>
              <dd>{num(inputBytes(target.body))} B</dd>
            </dl>
            <strong>{t("compression")}</strong>
            <div>
              {t("messageBreakdown", {
                total: reply.history_messages,
                recent: reply.recent_messages,
                excerpts: reply.excerpt_messages
              })}
            </div>
          </>
        )}
        <small>{t("estimateHint")}</small>
      </div>
    </Modal>
  );
}

export type ReceiptTarget = { id: string; label: string; first?: number };
export function ReceiptDialog({
  targets,
  close
}: {
  targets: ReceiptTarget[];
  close: () => void;
}) {
  const t = useStudioT();
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState<(NextStudioReceipt | undefined)[]>();
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void Promise.all(
        targets.map((row) =>
          lexiconStudio.scale
            .receipt({ request_id: row.id }, abort.signal)
            .catch(() => undefined)
        )
      ).then((values) => {
        if (!abort.signal.aborted) setRows(values);
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [targets, attempt]);
  const unknown = t("unknownUsage");
  const number = (n?: number | null, suffix = "") =>
    n == null ? unknown : num(n) + suffix;
  const totals = reportMetrics(rows?.filter((row) => row !== undefined) ?? []);
  return (
    <Modal
      width={640}
      open
      title={t(targets.length === 1 ? "receipt" : "batchReceipt")}
      onCancel={close}
      footer={<Button onClick={close}>{t("close")}</Button>}
    >
      <div className="studio-usage">
        {!rows ? (
          <Skeleton active />
        ) : (
          <>
            <div className="studio-budget">
              <strong>
                {t("hitRate")} ·{" "}
                {totals.rate === null ? unknown : percent(totals.rate)}
              </strong>
              <span>
                {t("receiptCount", { count: totals.known, total: rows.length })}
              </span>
            </div>
            {rows.some((row) => !row?.call_id) && (
              <Alert
                type="warning"
                title={t("usageMissing")}
                action={
                  <Button
                    onClick={() => {
                      setRows(undefined);
                      setAttempt((n) => n + 1);
                    }}
                  >
                    {t("retry")}
                  </Button>
                }
              />
            )}
            {targets.map(({ id, label, first }, idx) => {
              const row = rows[idx];
              return (
                <details key={id} open={rows.length === 1}>
                  <summary>
                    {label} · {number(row?.input_tokens)} /{" "}
                    {number(row?.output_tokens)} token
                  </summary>
                  <dl>
                    <dt>{t("usageCounts")}</dt>
                    <dd>
                      {number(row?.input_tokens)} / {number(row?.output_tokens)}
                    </dd>
                    <dt>{t("cacheCounts")}</dt>
                    <dd>
                      {number(row?.cache_hit_tokens)} /{" "}
                      {number(row?.cache_miss_tokens)}
                    </dd>
                    <dt>{t("firstToken")}</dt>
                    <dd>{number(first, " ms")}</dd>
                    <dt>{t("duration")}</dt>
                    <dd>{number(row?.duration_ms, " ms")}</dd>
                    <dt>{t("requestId")}</dt>
                    <dd>{id}</dd>
                    <dt>{t("callId")}</dt>
                    <dd>{row?.call_id ?? unknown}</dd>
                  </dl>
                </details>
              );
            })}
          </>
        )}
        <small>{t("receiptHelp")}</small>
      </div>
    </Modal>
  );
}
