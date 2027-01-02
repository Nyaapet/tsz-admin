import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Tag } from "@nyaapet/ui/admin/display";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { HttpError } from "@tsz/api-client";
import { lexiconStudio, lexiconWorkspace } from "@/lib/auth";
import {
  InspectionChanged,
  inspectionSkills,
  reviewText,
  type Inspection,
  type Finding
} from "./entryInspection";
import { freshThread } from "./model";
import { clipStudioText } from "./text";
import { useStudioT } from "./messages";
import { requestInput, type StudioSelection } from "./usage";
import type { EntryTarget } from "./entryStatus";
import { ReplyUsage, ReceiptDialog } from "./UsageDialogs";

type Props = {
  target: EntryTarget;
  report: Inspection;
  selection: StudioSelection;
  startReview: () => AbortController | undefined;
  busy: boolean;
};

function ReviewAction({ target, report, selection, busy, startReview }: Props) {
  const t = useStudioT();
  const [excerpt, setExcerpt] = useState<{ text: string; partial: boolean }>();
  const [running, setRunning] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string>();
  const [receipt, setReceipt] = useState<string>();
  const [showReceipt, setShowReceipt] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    []
  );
  function stop() {
    active.current?.abort();
    active.current = undefined;
    setRunning(false);
    setError(t("stopped"));
  }
  async function review(confirmed = false) {
    if (active.current || busy || (confirmed && !excerpt)) return;
    const controller = confirmed ? startReview() : new AbortController();
    if (!controller) return;
    const { signal } = controller;
    active.current = controller;
    if (confirmed)
      signal.addEventListener(
        "abort",
        () => {
          if (active.current === controller) {
            active.current = undefined;
            setRunning(false);
            setError(t("stopped"));
          }
        },
        { once: true }
      );
    setRunning(true);
    setError(undefined);
    if (confirmed) setExcerpt(undefined);
    let dispatched = false;
    try {
      const entry = await lexiconWorkspace.get(target.id);
      if (signal.aborted) return;
      if (entry.id !== target.id || entry.revision !== report.draft)
        throw new InspectionChanged();
      const raw = reviewText(entry, {
        meaning: t("reviewMeaning"),
        definition: t("diffDefinition"),
        equivalent: t("diffEquivalent"),
        example: t("diffExample"),
        translation: t("reviewTranslation"),
        unavailable: t("reviewNoExamples")
      });
      const text = clipStudioText(raw, 12000);
      if (!confirmed) {
        setExcerpt({ text, partial: raw.length > text.length });
        return;
      }
      if (text !== excerpt!.text) throw new InspectionChanged();
      const thread = {
        ...freshThread(),
        references: [{ name: t("reviewContent"), text }]
      };
      const input = requestInput(
        thread,
        t("reviewInstruction"),
        "chat",
        [],
        undefined,
        true,
        selection
      );
      setReceipt(undefined);
      setAnswer("");
      dispatched = true;
      const result = await lexiconStudio.chat(
        input,
        (delta) => {
          if (!signal.aborted) setAnswer((prev) => prev + delta);
        },
        signal
      );
      if (!signal.aborted) {
        setAnswer(result);
        setReceipt(input.request_id);
      }
    } catch (e) {
      if (signal.aborted) return;
      setError(
        t(
          e instanceof InspectionChanged
            ? "inspectionChanged"
            : e instanceof HttpError && e.status === 403
              ? "inspectionDenied"
              : dispatched
                ? "reviewFailed"
                : "inspectionFailed"
        )
      );
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setRunning(false);
        if (confirmed) controller.abort();
      }
    }
  }
  return (
    <>
      <div className="studio-inspect-tools">
        {running ? (
          !busy && (
            <Button type="link" size="small" onClick={stop}>
              {t("stop")}
            </Button>
          )
        ) : (
          <Button size="small" disabled={busy} onClick={() => void review()}>
            {t("reviewAI")}
          </Button>
        )}
        {running && <span role="status">{t("busy")}…</span>}
        {receipt && lexiconStudio.scale && (
          <ReplyUsage
            key={receipt}
            active
            id={receipt}
            label={t("reviewAI")}
            inspect={() => setShowReceipt(true)}
          />
        )}
      </div>
      {error && <Alert type="warning" title={error} />}
      {answer && (
        <div className="studio-review-answer">
          <strong>{t("reviewAdvice")}</strong>
          <p>{answer}</p>
        </div>
      )}
      {excerpt && (
        <Modal
          open
          width={640}
          title={t("reviewConfirm")}
          okText={t("reviewBegin")}
          cancelText={t("cancel")}
          onCancel={() => setExcerpt(undefined)}
          onOk={() => void review(true)}
          okButtonProps={{ disabled: busy || running }}
        >
          <p>
            {t("reviewCost", {
              model:
                (selection.model === "deepseek-flash"
                  ? "DeepSeek Flash"
                  : "DeepSeek V4 Pro") +
                " · " +
                t(
                  (
                    {
                      none: "effortNone",
                      low: "effortLow",
                      high: "effortHigh",
                      max: "effortMax"
                    } as const
                  )[selection.reasoningEffort]
                )
            })}
          </p>
          {excerpt.partial && (
            <Alert type="warning" title={t("reviewTruncated")} />
          )}
          <pre className="studio-inspect-source">{excerpt.text}</pre>
        </Modal>
      )}
      {receipt && showReceipt && (
        <ReceiptDialog
          targets={[{ id: receipt, label: t("reviewAI") }]}
          close={() => setShowReceipt(false)}
        />
      )}
    </>
  );
}

function Item({ item }: { item: Finding }) {
  const t = useStudioT();
  const diff = item.before !== undefined || item.after !== undefined;
  return (
    <li>
      <div className="studio-inspect-field">
        {item.index !== undefined && (
          <span>{t("inspectMeaning", { index: item.index })}</span>
        )}
        {item.key === "blocker" || item.key === "advisory" ? (
          <Tag color={item.key === "blocker" ? "error" : "warning"}>
            {t(item.key)}
          </Tag>
        ) : (
          <span>{t(item.key)}</span>
        )}
        {item.detail && <span>{item.detail}</span>}
        {item.readiness && <span>{t(item.readiness)}</span>}
      </div>
      {diff && (
        <dl className="studio-inspect-diff">
          <dt>{t("beforePublish")}</dt>
          <dd>{item.before || t("absentValue")}</dd>
          <dt>{t("afterDraft")}</dt>
          <dd>{item.after || t("absentValue")}</dd>
        </dl>
      )}
    </li>
  );
}

export function InspectionReport(props: Props) {
  const { target, report } = props;
  const t = useStudioT();
  const title = t(inspectionSkills[report.kind].label);
  const color =
    report.summary === "inspectionBlocked"
      ? "error"
      : report.summary === "checkClear"
        ? "success"
        : report.summary === "inspectFindings"
          ? "warning"
          : "default";
  const findings = report.items;
  return (
    <div
      className="studio-inspection"
      role="group"
      aria-label={target.headword + " " + title}
    >
      <div className="studio-state-heading">
        <Link
          className="studio-entry-link"
          to={`/lexicon-next/${target.id}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("viewEntry") + " " + target.headword}
        >
          {target.headword}
        </Link>
        <strong>{title}</strong>
        <Tag color={color}>{t(report.summary)}</Tag>
      </div>
      <div className="studio-state-details">
        {(report.summary === "checkClear" ||
          report.summary === "inspectionBlocked" ||
          report.summary === "checkUnknown") && (
          <>
            <span>
              {t("inspectBlocks", {
                count: findings.filter((i) => i.key === "blocker").length
              })}
            </span>
            <span>
              {t("inspectWarnings", {
                count: findings.filter((i) => i.key === "advisory").length
              })}
            </span>
          </>
        )}
        {report.published !== undefined && (
          <span>
            {t("beforePublish")} <b>v{report.published}</b>
          </span>
        )}
        <span>
          {t("afterDraft")} <b>v{report.draft}</b>
        </span>
        {report.meanings !== undefined && (
          <span>
            {t("inspectionCounts", {
              meanings: report.meanings,
              definitions: report.definitions
            })}
          </span>
        )}
        {report.examples !== undefined && (
          <span>{t("inspectedExamples", { count: report.examples })}</span>
        )}
      </div>
      {findings.length > 0 && (
        <ul>
          {findings.slice(0, 6).map((item, i) => (
            <Item key={i} item={item} />
          ))}
        </ul>
      )}
      {findings.length > 6 && (
        <details>
          <summary>{t("inspectMore", { count: findings.length - 6 })}</summary>
          <ul>
            {findings.slice(6).map((item, i) => (
              <Item key={i} item={item} />
            ))}
          </ul>
        </details>
      )}
      <p>
        {t(
          report.kind === "check"
            ? "checkScope"
            : report.kind === "diff"
              ? "diffScope"
              : "inspectScope"
        )}
      </p>
      {report.kind === "review" && !!report.meanings && (
        <ReviewAction {...props} />
      )}
    </div>
  );
}
