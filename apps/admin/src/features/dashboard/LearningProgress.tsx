import { useState } from "react";
import type { AdminDashboardOverview } from "@tsz/types";
import { Card, EmptyState } from "@nyaapet/ui/admin/display";
import { useDashboardTranslation } from "./i18n";

const states = ["completed", "in_progress", "not_started"] as const;
type ProgressState = (typeof states)[number];

export function LearningProgress({ data }: { data: AdminDashboardOverview }) {
  const { t, i18n } = useDashboardTranslation();
  const [hovered, setHovered] = useState<ProgressState>();
  const [focused, setFocused] = useState<ProgressState>();
  const active = hovered ?? focused;
  const progress = data.learning_progress;
  const total = states.reduce((n, state) => n + progress[state], 0);
  const count = (n: number) => n.toLocaleString(i18n.language);
  const percent = new Intl.NumberFormat(i18n.language, {
    style: "percent",
    maximumFractionDigits: 1
  });
  function share(value: number) {
    const ratio = value / total;
    if (value > 0 && ratio < 0.001) return `<${percent.format(0.001)}`;
    if (value < total && ratio > 0.999) return `>${percent.format(0.999)}`;
    return percent.format(ratio);
  }
  const parts = states.filter((state) => progress[state] > 0);
  // 极小分项使用平头和按比例缩小的间隙，防止固定圆头吃掉整个分项。
  const smallest = total
    ? Math.min(...parts.map((state) => (progress[state] / total) * 100))
    : 0;
  const rounded = smallest > 4.5;
  const gap =
    parts.length === 1 ? 0 : rounded ? 4.5 : Math.min(0.65, smallest / 4);
  const center = count(active ? progress[active] : total);

  return (
    <Card
      className="dashboard-learning"
      role="region"
      aria-labelledby="learning-title"
      title={
        <h2 className="dashboard-panel-title" id="learning-title">
          {t("learning_today")}
        </h2>
      }
      extra={<span className="dashboard-total">{t("progress_breakdown")}</span>}
    >
      {total === 0 ? (
        <EmptyState description={t("no_learning")} />
      ) : (
        <div className="dashboard-composition">
          <div className="dashboard-ring">
            <svg
              viewBox="0 0 180 180"
              aria-hidden="true"
              onPointerLeave={() => setHovered(undefined)}
            >
              {parts.map((state, i) => {
                const start =
                  (parts
                    .slice(0, i)
                    .reduce((sum, key) => sum + progress[key], 0) /
                    total) *
                  100;
                const length = (progress[state] / total) * 100 - gap;
                return (
                  <circle
                    key={state}
                    data-part={state}
                    data-muted={
                      (active && progress[active] > 0 && state !== active) ||
                      undefined
                    }
                    onPointerEnter={() => setHovered(state)}
                    onPointerLeave={() => setHovered(undefined)}
                    cx="90"
                    cy="90"
                    r="74"
                    pathLength="100"
                    transform="rotate(-90 90 90)"
                    strokeWidth="17"
                    fill="none"
                    strokeLinecap={rounded ? "round" : "butt"}
                    strokeDasharray={
                      gap ? `${length} ${100 - length}` : undefined
                    }
                    strokeDashoffset={-start - gap / 2}
                  />
                );
              })}
            </svg>
            <output aria-label={t("learning_progress")}>
              <strong data-long={center.length > 5 || undefined}>
                {center}
              </strong>
              <span>{active ? t(active) : t("total_tasks")}</span>
            </output>
          </div>
          <ul
            className="dashboard-legend"
            aria-label={t("task_count", { count: total })}
          >
            {states.map((state) => (
              <li
                key={state}
                data-part={state}
                data-active={state === active || undefined}
                tabIndex={0}
                onPointerEnter={() => setHovered(state)}
                onPointerLeave={() => setHovered(undefined)}
                onFocus={() => setFocused(state)}
                onBlur={() => setFocused(undefined)}
              >
                <span>{t(state)}</span>
                <strong>{count(progress[state])}</strong>
                <small>{share(progress[state])}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="dashboard-footnote">
        {t("tasks_completed", { total: count(data.tasks.completed) })}
      </div>
    </Card>
  );
}
