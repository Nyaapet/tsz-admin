import { Card, EmptyState } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";
import { useDashboardTranslation } from "@/features/dashboard/i18n";
import { CountUp } from "./CountUp";
import { useState } from "react";
import type { DashboardWeeklyPoint } from "@tsz/types";
import {
  BarChart,
  Bar,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { ChartNoAxesColumnIcon, CheckIcon, Table2Icon } from "lucide-react";
import { Link } from "react-router-dom";
import { canVisitAdminRoute } from "@/lib/adminPageRoutes";
import { useAuthStore } from "@/lib/auth";
import type { ConsoleOutletContext } from "@/layouts/ConsoleLayout";
import { useOutletContext } from "react-router-dom";
import { Button as UIAction, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";
import type { CSSProperties, ReactNode } from "react";

const dashboardUiStyle = {
  "--ny-fill": "var(--ui-color-primary)",
  "--ny-ink": "var(--ui-color-primary-ink)",
  "--ny-text": "var(--ui-color-text)",
  "--ny-muted": "var(--ui-color-text-secondary)",
  "--ny-surface": "var(--ui-color-bg-container)",
  "--ny-border": "var(--ui-color-border)",
  display: "contents"
} as CSSProperties;

function WeekButton({
  children,
  pressed,
  onClick,
  theme,
  "aria-label": ariaLabel
}: {
  children: ReactNode;
  pressed: boolean;
  onClick: () => void;
  theme?: "light" | "dark";
  "aria-label"?: string;
}) {
  return (
    <Theme mode={theme ?? "system"} style={dashboardUiStyle}>
      <UIAction
        variant="ghost"
        type="button"
        aria-pressed={pressed}
        aria-label={ariaLabel}
        onClick={onClick}
        className="!rounded-none !border-0 !bg-transparent !px-0 !shadow-none"
      >
        {children}
      </UIAction>
    </Theme>
  );
}

/** Weekly buckets use calendar dates directly; UTC arithmetic prevents local timezone shifts. */
export function weekEnd(start: string) {
  const date = new Date(`${start}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 6);
  return date.toISOString().slice(0, 10);
}

export function ContentTrend({
  data,
  generatedAt,
  children
}: {
  data: DashboardWeeklyPoint[];
  generatedAt?: string;
  children?: React.ReactNode;
}) {
  const { theme } = useOutletContext<ConsoleOutletContext | undefined>() ?? {};
  const reducedMotion =
    !window.matchMedia ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { t, i18n } = useDashboardTranslation();
  const [table, setTable] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<string>();
  const profile = useAuthStore((s) => s.profile);
  const selected =
    data.find((item) => item.week_start === selectedWeek) ?? data.at(-1);
  const date = generatedAt
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Shanghai",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date(generatedAt))
    : undefined;
  const ongoing =
    selected &&
    date &&
    selected.week_start <= date &&
    weekEnd(selected.week_start) >= date;
  const detailLink = selected
    ? `/lexicon-next?created_from=${selected.week_start}&created_to=${weekEnd(selected.week_start)}&created_timezone=Asia%2FShanghai`
    : "/lexicon-next";
  const noRecentEntries =
    !table && (!data.length || data.every((point) => point.value === 0));
  const weekSelector = (
    <div
      className="dashboard-week-selector"
      role="group"
      aria-label={t("select_week")}
      style={{
        gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))`
      }}
    >
      {data.map((point) => (
        <WeekButton
          key={point.week_start}
          aria-label={t("view_week", { date: point.week_start })}
          pressed={point.week_start === selected?.week_start}
          onClick={() => setSelectedWeek(point.week_start)}
          theme={theme}
        >
          {point.week_start.slice(5).replace("-", ".")}
        </WeekButton>
      ))}
    </div>
  );

  return (
    <Card
      className="dashboard-trend"
      role="region"
      aria-labelledby="production-title"
      title={
        <div className="dashboard-queue-title">
          <h2 className="dashboard-panel-title" id="production-title">
            {t("production")}
          </h2>
          <span className="dashboard-total">{t("recent_weeks")}</span>
        </div>
      }
      extra={
        <Segmented<"chart" | "data">
          className="dashboard-switch dashboard-chart-controls"
          data-view={table ? "data" : "chart"}
          aria-label={t("display_mode")}
          value={table ? "data" : "chart"}
          onChange={(value) => setTable(value === "data")}
          options={[
            {
              value: "chart",
              label: (
                <>
                  <ChartNoAxesColumnIcon aria-hidden="true" />
                  {t("chart")}
                </>
              )
            },
            {
              value: "data",
              label: (
                <>
                  <Table2Icon aria-hidden="true" />
                  {t("data")}
                </>
              )
            }
          ]}
        />
      }
    >
      <div className="dashboard-chart-heading">
        <div className="dashboard-week-stat" aria-live="polite">
          <span>
            {selected
              ? `${selected.week_start.slice(5).replace("-", ".")} — ${weekEnd(selected.week_start).slice(5).replace("-", ".")}`
              : t("no_week")}
            {ongoing && <small>{t("ongoing_week")}</small>}
          </span>
          <strong>
            {selected ? (
              <CountUp
                value={selected.value}
                format={(value) => value.toLocaleString(i18n.language)}
              />
            ) : (
              "—"
            )}
            <small>{t("entry_unit", { count: selected?.value ?? 0 })}</small>
          </strong>
        </div>
        {selected && canVisitAdminRoute(profile, "/lexicon-next") && (
          <Link className="dashboard-more" to={detailLink}>
            {t("week_entries")}
          </Link>
        )}
      </div>
      {table ? (
        <div className="dashboard-data-table">
          <table>
            <caption className="sr-only">{t("weekly_table")}</caption>
            <thead>
              <tr>
                <th>{t("week_start")}</th>
                <th>{t("new_entries")}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((point) => (
                <tr
                  key={point.week_start}
                  data-selected={
                    point.week_start === selected?.week_start || undefined
                  }
                >
                  <td>
                    <WeekButton
                      onClick={() => setSelectedWeek(point.week_start)}
                      pressed={point.week_start === selected?.week_start}
                      theme={theme}
                    >
                      {point.week_start}
                      {point.week_start === selected?.week_start && (
                        <CheckIcon aria-hidden="true" size={14} />
                      )}
                    </WeekButton>
                  </td>
                  <td>
                    {point.value.toLocaleString(i18n.language)}{" "}
                    {t("entry_unit", { count: point.value })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : noRecentEntries ? (
        <div className="dashboard-trend-empty">
          <EmptyState title={t("no_recent_entries")} />
          {weekSelector}
        </div>
      ) : (
        <div
          className="dashboard-chart"
          role="group"
          aria-label={t("chart_label")}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 20, right: 8, left: -8, bottom: 0 }}
            >
              <CartesianGrid
                vertical={false}
                stroke="var(--ui-color-border-secondary)"
              />
              <XAxis
                dataKey="week_start"
                tick={false}
                height={8}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{
                  fill: "var(--ui-color-text-secondary)",
                  fontSize: "var(--ui-font-size-sm)"
                }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                cursor={{ fill: "var(--ui-color-fill-alter)" }}
                labelFormatter={(label) =>
                  t("week_tooltip", { date: String(label) })
                }
                formatter={(value) => [
                  Number(value).toLocaleString(i18n.language),
                  t("new_entries")
                ]}
                itemStyle={{ color: "var(--ui-color-text)" }}
                contentStyle={{
                  backgroundColor: "var(--ui-color-dashboard-panel)",
                  color: "var(--ui-color-text)",
                  border: 0,
                  borderRadius: "var(--ui-border-radius)",
                  fontSize: "var(--ui-font-size-sm)",
                  boxShadow: "var(--ui-shadow-overlay)"
                }}
              />
              <Bar
                dataKey="value"
                name={t("new_entries")}
                maxBarSize={24}
                radius={[4, 4, 0, 0]}
                isAnimationActive={!reducedMotion}
                animationDuration={600}
                animationEasing="ease-out"
                onClick={(_entry, index) =>
                  setSelectedWeek(data[index]?.week_start)
                }
              >
                <LabelList
                  position="top"
                  className="dashboard-selected-count"
                  valueAccessor={(_, index) =>
                    data[index] === selected
                      ? (selected?.value.toLocaleString(i18n.language) ?? "")
                      : ""
                  }
                />
                {data.map((point) => (
                  <Cell
                    key={point.week_start}
                    fill={
                      point.week_start === selected?.week_start
                        ? "var(--ui-color-dashboard-completed)"
                        : "var(--ui-color-dashboard-history)"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {!table && !noRecentEntries && weekSelector}
      {!table && children}
    </Card>
  );
}
