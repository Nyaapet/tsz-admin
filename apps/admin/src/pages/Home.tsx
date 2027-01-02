import { useDashboardTranslation } from "@/features/dashboard/i18n";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Skeleton
} from "@nyaapet/ui/admin/display";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminDashboardOverview } from "@tsz/types";
import { Link } from "react-router-dom";
import { useState } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  PlusIcon
} from "lucide-react";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { canVisitAdminRoute } from "@/lib/adminPageRoutes";
import { AiCostOverview } from "@/features/dashboard/AiCostOverview";
import { ContentTrend } from "@/features/dashboard/ContentTrend";
import { useWorkQueues, WorkPanel } from "@/features/dashboard/WorkPanel";
import { formatAmount } from "@/features/dashboard/display";
import { CountUp } from "@/features/dashboard/CountUp";
import { LearningProgress } from "@/features/dashboard/LearningProgress";
import "./home.css";

export function HomePage() {
  const { t, i18n } = useDashboardTranslation();
  const profile = useAuthStore((s) => s.profile);
  const client = useQueryClient();
  const dashboardKey = [
    "admin-dashboard",
    profile?.id,
    profile?.permission_version
  ];
  const fetching = useIsFetching({ queryKey: dashboardKey });
  const overview = useQuery({
    queryKey: [...dashboardKey, "overview"],
    enabled: !!profile,
    queryFn: ({ signal }) => api.dashboard.overview({ signal })
  });
  const generatedAt = overview.data?.generated_at;
  const queues = useWorkQueues(profile);
  const date =
    generatedAt &&
    new Date(generatedAt).toLocaleDateString(i18n.language, {
      month: "long",
      day: "numeric",
      weekday: "long",
      timeZone: "Asia/Shanghai"
    });
  return (
    <div className="dashboard">
      <PageHeader
        title={t("title")}
        actions={
          <>
            {generatedAt && (
              <time className="dashboard-updated" dateTime={generatedAt}>
                {t("updated")}{" "}
                {new Date(generatedAt).toLocaleTimeString(i18n.language, {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: "Asia/Shanghai"
                })}
              </time>
            )}
            <Button
              aria-label={t("refresh_home")}
              title={t("refresh_home")}
              icon={<RefreshCwIcon />}
              loading={fetching > 0}
              onClick={() =>
                void client.invalidateQueries({ queryKey: dashboardKey })
              }
            />
            {canVisitAdminRoute(profile, "/lexicon-next/new") && (
              <Link className="ui-btn ui-btn-primary" to="/lexicon-next/new">
                <PlusIcon aria-hidden="true" />
                {t("create_entry")}
              </Link>
            )}
          </>
        }
      >
        {queues.allClear ? (
          <>
            {date}
            <EmptyState className="dashboard-queue-clear" role="status">
              <CheckIcon aria-hidden="true" />
              {t("queue_clear")}
            </EmptyState>
          </>
        ) : (
          date
        )}
      </PageHeader>
      {profile && <WorkPanel profile={profile} queues={queues} />}
      <section className="dashboard-overview" aria-labelledby="overview-title">
        <div className="dashboard-overview-heading">
          <h2 id="overview-title">{t("overview")}</h2>
          <p className="dashboard-timezone">{t("time_scope")}</p>
        </div>
        {overview.isPending && (
          <Card aria-busy="true">
            <Skeleton active paragraph={{ rows: 6 }} />
          </Card>
        )}
        {overview.isError && (
          <Alert
            type="error"
            showIcon
            title={t("load_failed")}
            description={t("retry_help")}
            action={
              <Button
                onClick={() => void overview.refetch()}
                loading={overview.isFetching}
              >
                {t("retry")}
              </Button>
            }
          />
        )}
        {overview.data && <DashboardContent data={overview.data} />}
      </section>
      {profile?.role === "super_admin" && <CostPanel key={profile.id} />}
    </div>
  );
}

function CostPanel() {
  const { t } = useDashboardTranslation();
  // 初次展开才挂载；收起后保留已加载的费用，不重复请求。
  const [opened, setOpened] = useState<boolean>();
  return (
    <Card className="dashboard-cost">
      <div className="dashboard-cost-header">
        <h2 className="dashboard-panel-title">
          <Button
            type="text"
            aria-expanded={!!opened}
            aria-controls="cost-overview"
            onClick={() => setOpened(!opened)}
            icon={<ChevronRightIcon aria-hidden="true" />}
          >
            {t("ai_usage")}
          </Button>
        </h2>
        {opened ? (
          <Link className="dashboard-more" to="/ai-ledger">
            {t("costs_ledger")}
            <ChevronRightIcon aria-hidden="true" />
          </Link>
        ) : (
          <span className="dashboard-total">{t("estimates")}</span>
        )}
      </div>
      <div id="cost-overview" hidden={!opened}>
        {opened !== undefined && <AiCostOverview />}
      </div>
    </Card>
  );
}

function DashboardContent({ data }: { data: AdminDashboardOverview }) {
  const { t, i18n } = useDashboardTranslation();
  const canViewCoins = usePermission("coins.access");
  const count = (value: number) => value.toLocaleString(i18n.language);
  return (
    <>
      <Card className="dashboard-metrics">
        <dl className="dashboard-kpis" aria-label={t("platform_scale")}>
          <div className="dashboard-kpi">
            <dt>{t("entries_total")}</dt>
            <dd>
              <CountUp value={data.lexicon.total} format={count} />
              <small>{t("entry_unit", { count: data.lexicon.total })}</small>
            </dd>
            <p>
              {t("new_week")}
              <b>{count(data.lexicon.week)}</b>
            </p>
          </div>
          <div className="dashboard-kpi">
            <dt>{t("users_total")}</dt>
            <dd>
              <CountUp value={data.users.total} format={count} />
              <small>{t("user_unit", { count: data.users.total })}</small>
            </dd>
            <p>
              {t("new_seven_days")}
              <b>{count(data.users.last_7_days)}</b>
            </p>
          </div>
          <div className="dashboard-kpi">
            <dt>{t("tasks")}</dt>
            <dd>
              <CountUp value={data.tasks.total} format={count} />
              <small>{t("task_unit", { count: data.tasks.total })}</small>
            </dd>
            <p>
              {t("created_week")}
              <b>{count(data.tasks.week)}</b>
            </p>
          </div>
          {canViewCoins && (
            <div className="dashboard-kpi">
              <dt>
                {t("circulation")}
                <Link className="dashboard-more" to="/coins">
                  {t("ledger")}
                  <ChevronRightIcon aria-hidden="true" />
                </Link>
              </dt>
              <dd>
                <span>
                  {formatAmount(data.coins.circulation)
                    .split(",")
                    .map((group, index) => (
                      <span key={index}>
                        {index > 0 && (
                          <>
                            ,<wbr />
                          </>
                        )}
                        {group}
                      </span>
                    ))}
                </span>
                <small>{t("coin_unit")}</small>
              </dd>
              <p>
                {t("net_week")}
                <b>
                  {/^[1-9]\d*$/.test(data.coins.week_net) ? "+" : ""}
                  {formatAmount(data.coins.week_net)}
                </b>
              </p>
            </div>
          )}
        </dl>
      </Card>
      <div className="dashboard-analytics">
        <ContentTrend
          data={data.lexicon_creation}
          generatedAt={data.generated_at}
        >
          <div className="dashboard-production-numbers">
            <span>
              {t("new_month")}
              <strong>
                {count(data.lexicon.month)}{" "}
                {t("entry_unit", { count: data.lexicon.month })}
              </strong>
            </span>
            <span>
              {t("new_today")}
              <strong>
                {count(data.lexicon.today)}{" "}
                {t("entry_unit", { count: data.lexicon.today })}
              </strong>
            </span>
          </div>
        </ContentTrend>
        <LearningProgress data={data} />
      </div>
    </>
  );
}
