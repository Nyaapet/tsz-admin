import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Empty,
  PageHeader,
  Space,
  Tag
} from "@nyaapet/ui/admin/display";

import { DisclosureButton, DisclosurePanel } from "@nyaapet/ui/admin/controls";
import { reviewQuestions } from "@/lib/auth";

import type { ReviewTask, ReviewSummary, SuggestedQuestion } from "@tsz/types";
import { Section } from "./Material";
import { Failure, useFeedback } from "./actions";
import { useReviewText } from "./i18n";
import { Composer } from "./Composer";
import type { Done } from "./actions";

const diagnostics = [
  "missing_structure",
  "insufficient_correct_options",
  "overlapping_correct_options",
  "target_ineligible",
  "ineligible",
  "feedback",
  "source_missing",
  "withdrawn"
] as const;

function Counts({ counts }: { counts: Record<string, number> }) {
  const { t } = useReviewText();
  return (
    <div className="msr-counts">
      {Object.entries(counts).map(([reason, n]) => {
        const key = diagnostics.find((k) => k === reason);
        return (
          <span key={reason}>
            {key ? t(key) : reason} <strong>{n}</strong>
          </span>
        );
      })}
    </div>
  );
}

function Choices({
  task,
  batch,
  queryKey,
  pick
}: {
  task: ReviewTask;
  batch: string;
  queryKey: string[];
  pick: (v: SuggestedQuestion) => void;
}) {
  const { t } = useReviewText();
  const result = useQuery({
    queryKey: [...queryKey, "recommend", task.target],
    queryFn: ({ signal }) =>
      reviewQuestions(
        { action: "recommend", target: task.target },
        batch,
        signal
      ),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false
  });
  if (result.isError)
    return <Failure error={result.error} retry={() => void result.refetch()} />;
  if (!result.data) return <Card loading />;
  const { suggestions, rejections } = result.data;
  return (
    <div className="msr-stack">
      {!suggestions.length && <Alert type="warning" title={t("no_pair")} />}
      {suggestions.map((item, i) => (
        <div key={item.material_hash} className="msr-match">
          <div className="msr-pick">
            <Tag color={item.topic ? "processing" : "warning"}>
              {t(i === 0 ? "first" : "alternative")}
            </Tag>
            {item.material.distractors.map((o) => (
              <div key={o.source.definition_id}>
                <strong lang="en">{o.spelling}</strong> · {o.definition}
              </div>
            ))}
            {item.signals.map((s) => (
              <div className="msr-muted" key={s}>
                {s}
              </div>
            ))}
            {!item.topic && (
              <div className="msr-muted">{t("topic_unknown")}</div>
            )}
          </div>
          <Button onClick={() => pick(item)}>{t("adopt")}</Button>
        </div>
      ))}
      {!!Object.keys(rejections).length && (
        <details>
          <summary>{t("exclude")}</summary>
          <Counts counts={rejections} />
        </details>
      )}
    </div>
  );
}

export function Recommendations({
  batch,
  queryKey,
  done,
  back,
  manual,
  items,
  open
}: {
  batch: string;
  queryKey: string[];
  done: Done;
  back: () => void;
  manual: () => void;
  items: ReviewSummary[];
  open: (id: string) => void;
}) {
  const { t } = useReviewText();
  const panelPrefix = useId();
  const [selected, setSelected] = useState<string>();
  const [adopted, setAdopted] = useState<SuggestedQuestion>();
  const scan = useQuery({
    queryKey: [...queryKey, "scan"],
    queryFn: ({ signal }) => reviewQuestions({ action: "scan" }, batch, signal),
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0
  });
  function refresh() {
    setSelected(undefined);
    void scan.refetch();
  }
  const feedback = useFeedback(batch, refresh);
  const data = scan.data;
  if (adopted)
    return (
      <Composer
        batch={batch}
        recommended={adopted}
        queryKey={queryKey}
        done={done}
        back={() => {
          setAdopted(undefined);
          refresh();
        }}
      />
    );
  const flagged = items.filter(
    (item) => item.disputed && item.state === "published"
  );
  return (
    <>
      <PageHeader
        title={t("recommend")}
        actions={
          <>
            <Button onClick={back}>{t("back")}</Button>
            <Button onClick={manual}>{t("manual")}</Button>
            <Button onClick={refresh} loading={scan.isFetching}>
              {t("refresh")}
            </Button>
          </>
        }
      >
        {t("profile")} · {t("batch", { run: batch })}
      </PageHeader>
      {scan.isError ? (
        <Failure error={scan.error} retry={refresh} />
      ) : !data ? (
        <Card loading />
      ) : (
        <>
          {flagged.map((item) => (
            <Alert
              key={item.id}
              type="warning"
              title={item.prompt + " · " + t("dispute_notice")}
              action={
                <Button onClick={() => open(item.id)}>{t("open")}</Button>
              }
            />
          ))}
          <Section
            id="msr-scan"
            title={t("scan")}
            extra={t("elapsed", { n: Math.round(data.work_seconds / 6) / 10 })}
          >
            <div className="msr-metrics">
              {(
                [
                  ["word_count", data.entry_count],
                  ["unit_count", data.unit_count],
                  ["available", data.eligible_count],
                  ["automatic", data.automatic_count],
                  ["reused", data.reviewed_count],
                  ["in_progress", data.existing_count]
                ] as const
              ).map(([key, n]) => (
                <div key={key}>
                  <div className="msr-muted">{t(key)}</div>
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            {!!Object.keys(data.gaps).length && (
              <div className="msr-gaps">
                <strong>{t("gaps")}</strong>
                <Counts counts={data.gaps} />
              </div>
            )}
          </Section>
          {feedback.isError && (
            <Failure error={feedback.error} retry={feedback.retry} />
          )}
          <Section
            id="msr-tasks"
            title={t("todo_recommend")}
            extra={data.tasks.length}
          >
            {data.tasks.length === 0 && <Empty description={t("empty_scan")} />}
            {data.tasks.map((task) => {
              const key =
                task.target.target_entry_id + task.target.structure_id;
              const open = selected === key;
              const panelId = panelPrefix + "-" + key;
              return (
                <div className="msr-pair" key={key}>
                  <div className="msr-match">
                    <div>
                      <strong lang="en">{task.prompt}</strong>
                      {task.definitions.map((d) => (
                        <div key={d}>{d}</div>
                      ))}
                    </div>
                    <Space wrap>
                      <Button
                        type="link"
                        disabled={feedback.isPending}
                        onClick={() =>
                          feedback.send({
                            action: "feedback",
                            kind: "defer",
                            target: task.target
                          })
                        }
                      >
                        {t("defer")}
                      </Button>
                      <DisclosureButton
                        className="msr-suggestions-toggle"
                        disabled={feedback.isPending}
                        expanded={open}
                        controls={open ? panelId : undefined}
                        onExpandedChange={(next) =>
                          setSelected(next ? key : undefined)
                        }
                        expandText={t("view")}
                        collapseText={t("hide_suggestions")}
                      />
                    </Space>
                  </div>
                  <DisclosurePanel open={open} id={panelId} unmountOnClose>
                    <Choices
                      batch={batch}
                      queryKey={queryKey}
                      task={task}
                      pick={setAdopted}
                    />
                  </DisclosurePanel>
                </div>
              );
            })}
          </Section>
          {!!data.deferred.length && (
            <Section id="msr-deferred" title={t("deferred")}>
              {data.deferred.map((task) => (
                <div
                  className="msr-match"
                  key={task.target.target_entry_id + task.target.structure_id}
                >
                  <strong lang="en">{task.prompt}</strong>
                  <Button
                    disabled={feedback.isPending}
                    onClick={() =>
                      feedback.send({
                        action: "feedback",
                        kind: "resume",
                        target: task.target
                      })
                    }
                  >
                    {t("resume")}
                  </Button>
                </div>
              ))}
            </Section>
          )}
        </>
      )}
    </>
  );
}
