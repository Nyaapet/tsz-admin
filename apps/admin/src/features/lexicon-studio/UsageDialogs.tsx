import { ChartNoAxesColumn } from "lucide-react";
import { useEffect, useState, useId } from "react";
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
import {
  inputBytes,
  reportMetrics,
  usageStats,
  skillSuggestionRequest
} from "./usage";

const num = (count: number) => count.toLocaleString();
const percent = (ratio: number) =>
  ratio.toLocaleString(undefined, {
    style: "percent",
    maximumFractionDigits: ratio > 0 && ratio < 0.01 ? 3 : 1
  });
function ContextContents({ body }: { body: NextStudioChatInput }) {
  const t = useStudioT();
  const [take, setTake] = useState(12);
  const requirements =
    body.mode === "chat" && body.requirements?.[0] === skillSuggestionRequest
      ? body.requirements.slice(1)
      : body.requirements;
  return (
    <div className="studio-context-contents">
      {body.question && (
        <>
          <strong>{t("contextPrompt")}</strong>
          <p>{body.question}</p>
        </>
      )}
      {body.instructions && (
        <details open>
          <summary>{t("currentRules")}</summary>
          <p>{body.instructions}</p>
        </details>
      )}
      {!!requirements?.length && (
        <details>
          <summary>
            {t("instructions")} · {num(requirements.length)}
          </summary>
          <ol>
            {requirements.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ol>
        </details>
      )}
      {!!body.references.length && (
        <details>
          <summary>
            {t("contextSources")} · {body.references.length}
          </summary>
          {body.references.map(({ name, text }, i) => (
            <div key={i}>
              <strong>{name}</strong>
              <p>{text}</p>
            </div>
          ))}
        </details>
      )}
      {!!body.images?.length && (
        <details>
          <summary>
            {t("contextImages")} · {body.images.length}
          </summary>
          {body.images.map(({ name }, i) => (
            <p key={i}>{name}</p>
          ))}
        </details>
      )}
      {!!body.history.length && (
        <details>
          <summary>
            {t("contextHistory")} · {num(body.history.length)}
          </summary>
          {body.history.length > take && (
            <Button
              type="link"
              size="small"
              onClick={() => setTake((n) => n + 12)}
            >
              {t("earlier")}
            </Button>
          )}
          {body.history.slice(-take).map(({ role, content }, i) => (
            <div key={i}>
              <strong>
                {t(role === "user" ? "contextUser" : "assistant")}
              </strong>
              <p>{content}</p>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

export type EstimateTarget = { label: string; body: NextStudioChatInput };
export function EstimateDialog({
  targets,
  lastInput,
  hint,
  close
}: {
  targets: EstimateTarget[];
  hint?: string;
  lastInput?: number;
  close: (result?: NextStudioEstimate) => void;
}) {
  const t = useStudioT();
  const wordId = useId();
  const [pos, setPos] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const target = targets[pos]!;
  const [reply, setReply] = useState<NextStudioEstimate>();
  const [problem, setProblem] = useState<
    "contextLimit" | "estimateFailed" | "invalidRequest"
  >();
  useEffect(() => {
    if (!target.body.question) return;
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
      width={640}
      title={t("estimate")}
      open
      onCancel={() => close(reply)}
      footer={<Button onClick={() => close(reply)}>{t("close")}</Button>}
    >
      <div className="studio-usage">
        {targets.length > 1 && (
          <Select
            id={wordId}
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
        {!target.body.question ? (
          <>
            <div className="studio-budget">
              {lastInput !== undefined && (
                <strong>{t("inputCount", { sent: num(lastInput) })}</strong>
              )}
              <span>{t("contextPolicy")}</span>
            </div>
            <small>{t("contextEmpty")}</small>
          </>
        ) : problem ? (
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
        {target.body.question && <small>{hint ?? t("estimateHint")}</small>}
        <ContextContents key={pos} body={target.body} />
      </div>
    </Modal>
  );
}

function speedText(value: number) {
  return (
    value.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " token/s"
  );
}

export function ReplyUsage({
  id,
  label,
  inspect,
  active
}: {
  id: string;
  label: string;
  inspect: () => void;
  active: boolean;
}) {
  const t = useStudioT();
  const [row, setRow] = useState<NextStudioReceipt | null>();
  // Only fetch the latest answer when opening a long conversation. Keep already
  // displayed metrics in place when the next answer arrives.
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      const value = await lexiconStudio.scale
        .receipt({ request_id: id }, abort.signal)
        .catch(() => null);
      if (!abort.signal.aborted) setRow(value);
    }, 0);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, active]);
  const stats = row && usageStats(row);
  const summary = [
    stats?.total != null && num(stats.total) + " tokens",
    stats?.speed != null &&
      stats.speed.toLocaleString(undefined, { maximumFractionDigits: 1 }) +
        " t/s"
  ]
    .filter(Boolean)
    .join(" · ");
  const name = t("receipt") + " · " + label;
  return (
    <Button
      size="small"
      type="text"
      className="studio-reply-usage"
      aria-label={name}
      aria-description={summary || undefined}
      title={summary ? name + " · " + t("speedHint") : name}
      icon={summary ? undefined : <ChartNoAxesColumn />}
      onClick={inspect}
    >
      {summary || undefined}
    </Button>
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
              const stats = row && usageStats(row);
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
                    <dt>{t("tokenTotal")}</dt>
                    <dd>{number(stats?.total, " token")}</dd>
                    <dt>{t("averageSpeed")}</dt>
                    <dd>
                      {stats?.speed == null ? unknown : speedText(stats.speed)}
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
        <small>
          {t("speedHint")} {t("receiptHelp")}
        </small>
      </div>
    </Modal>
  );
}
