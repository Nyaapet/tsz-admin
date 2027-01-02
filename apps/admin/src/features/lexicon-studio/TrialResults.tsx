import { ReplyUsage } from "./UsageDialogs";
import { Button, Card, Tag, Alert } from "@nyaapet/ui/admin/display";
import { Checkbox, Input } from "@nyaapet/ui/admin/forms";
import { Flag, MessageSquare } from "lucide-react";
import { useStudioT } from "./messages";
import { MarkdownBody } from "./MarkdownBody";
import { gradedRequest } from "./graded";
import { GradedPreview } from "./GradedPreview";
import { templateLabel, type Turn, type VersionRef } from "./model";
import type { Trial } from "./useDesk";
import type { useConversation } from "./useConversation";

function Result({ turn }: { turn: Turn }) {
  if (!turn.answer) return null;
  if (turn.graded)
    return turn.status === "done" || turn.error === "invalidPreview" ? (
      <GradedPreview answer={turn.answer} question={turn.question} />
    ) : (
      <pre>{turn.answer}</pre>
    );
  return <MarkdownBody text={turn.answer} />;
}
const colors = {
  waiting: "default",
  unknown: "warning",
  done: "success",
  running: "processing",
  failed: "error",
  stopped: "default"
} as const;

export function TrialResults({
  rows,
  inspect,
  versions,
  rules,
  graded,
  busy,
  live,
  edit,
  ask
}: {
  rows: Trial[];
  inspect?: (rows: { id: string; label: string }[]) => void;
  versions: Map<string, VersionRef>;
  rules: string;
  graded?: boolean;
  busy: boolean;
  live: ReturnType<typeof useConversation>["live"];
  edit: (word: string, patch: Partial<Trial>) => void;
  ask: (word: string) => void;
}) {
  const t = useStudioT();
  const matches = (turn: Turn) =>
    turn.rules === rules &&
    !!turn.graded === (graded ?? gradedRequest(rules, turn.question));
  const usage = rows.flatMap((r) =>
    r.requestId && r.status !== "running"
      ? [{ id: r.requestId, label: r.word }]
      : []
  );
  const current = rows.filter(
    (r) => r.status === "done" && r.result && matches(r.result)
  ).length;
  return (
    <div className="studio-transcript" tabIndex={0} aria-label={t("trials")}>
      <div className="studio-reading studio-trials">
        <div className="studio-field-header">
          <h2>{t("trials")}</h2>
          <small role="status">
            {t("covered", { count: current, total: rows.length })}
          </small>
          {inspect && usage.length > 0 && (
            <Button type="link" size="small" onClick={() => inspect(usage)}>
              {t("batchReceipt")}
            </Button>
          )}
        </div>
        {rows.map((r) => {
          const result = r.result;
          const ref = result?.versionRef ?? versions.get(result?.runId ?? "");
          const previousRef =
            r.previous?.versionRef ?? versions.get(r.previous?.runId ?? "");
          const stale = result && r.status === "done" && !matches(result);
          const label =
            r.status === "failed"
              ? "failedTrial"
              : r.status === "running"
                ? "busy"
                : r.status;
          return (
            <Card
              key={r.word}
              size="small"
              data-selected={r.selected}
              title={
                <div className="studio-trial-title">
                  <Checkbox
                    aria-label={t("selectWord", { word: r.word })}
                    checked={r.selected}
                    disabled={busy}
                    onChange={(e) =>
                      edit(r.word, { selected: e.target.checked })
                    }
                  >
                    {r.word}
                  </Checkbox>
                  {ref && <small>{templateLabel(ref.name, ref.version)}</small>}
                  <Tag color={stale ? "default" : colors[r.status]}>
                    {stale ? t("outdated") : t(label)}
                  </Tag>
                </div>
              }
              extra={
                r.status === "done" && (
                  <div className="studio-trial-tools">
                    <Button
                      type="text"
                      aria-label={t("trialAsk", { word: r.word })}
                      title={t("trialAsk", { word: r.word })}
                      size="small"
                      icon={<MessageSquare />}
                      disabled={busy}
                      onClick={() => ask(r.word)}
                    />

                    <Button
                      type="text"
                      size="small"
                      icon={<Flag />}
                      aria-pressed={!!r.marked}
                      aria-label={t("markWord", { word: r.word })}
                      disabled={busy}
                      onClick={() =>
                        edit(r.word, { marked: !r.marked, selected: !r.marked })
                      }
                    >
                      {t(r.marked ? "marked" : "bad")}
                    </Button>
                  </div>
                )
              }
            >
              {r.previous && (
                <details className="studio-trial-old" open>
                  <summary>
                    {t("previousResult")}
                    {previousRef &&
                      " · " +
                        templateLabel(previousRef.name, previousRef.version)}
                  </summary>
                  <Result turn={r.previous} />
                  {r.previousNote && (
                    <p>
                      {t("reason")} · {r.previousNote}
                    </p>
                  )}
                  {r.previous.rules && (
                    <details>
                      <summary>{t("previousRules")}</summary>
                      <MarkdownBody text={r.previous.rules} />
                    </details>
                  )}
                </details>
              )}
              {r.previous && <strong>{t("newResult")}</strong>}
              {r.status === "running" && live ? (
                live.graded ? (
                  <p>{t("checking", { count: live.answer.length })}</p>
                ) : (
                  <MarkdownBody text={live.answer} />
                )
              ) : (
                result && <Result turn={result} />
              )}
              {inspect && r.requestId && r.status !== "running" && (
                <ReplyUsage
                  key={r.requestId}
                  id={r.requestId}
                  label={r.word}
                  inspect={() => inspect([{ id: r.requestId!, label: r.word }])}
                  active
                />
              )}
              {r.status === "unknown" && (
                <Alert type="warning" title={t("interrupted")} />
              )}
              {r.status === "failed" && result?.error !== "invalidPreview" && (
                <Alert type="error" title={t(result?.error ?? "failed")} />
              )}
              {stale && (
                <details>
                  <summary>{t("rulesUpdated")}</summary>
                  <strong>{t("previousRules")}</strong>
                  <pre>{result.rules || "—"}</pre>
                  {result.graded && <small>{t("graded")}</small>}
                  <strong>{t("currentRules")}</strong>
                  <pre>{rules || "—"}</pre>
                  {(graded ?? gradedRequest(rules, result.question)) && (
                    <small>{t("graded")}</small>
                  )}
                </details>
              )}
              {(r.marked || r.note) && (
                <Input
                  aria-label={t("reason") + " " + r.word}
                  placeholder={t("reason")}
                  maxLength={300}
                  disabled={busy}
                  value={r.note ?? ""}
                  onChange={(e) => edit(r.word, { note: e.target.value })}
                />
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
