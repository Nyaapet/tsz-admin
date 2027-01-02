import { useDashboardTranslation } from "@/features/dashboard/i18n";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Skeleton, Space, Tag } from "@nyaapet/ui/admin/display";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { RotateCwIcon } from "lucide-react";
import { api, useAuthStore } from "@/lib/auth";
import { formatEstimatedCost } from "@/features/ai-ledger/cost";

export function AiCostOverview() {
  const profile = useAuthStore((state) => state.profile);
  if (profile?.role !== "super_admin") return null;
  return <CostOverview key={profile.id} adminId={profile.id} />;
}

function CostOverview({ adminId }: { adminId: string }) {
  const { t, i18n } = useDashboardTranslation();
  const result = useQuery({
    queryKey: ["ai-cost-overview", adminId],
    queryFn: ({ signal }) => api.aiLedger.costOverview({ signal }),
    retry: false,
    gcTime: 0
  });
  if (result.isPending) return <Skeleton active paragraph={{ rows: 3 }} />;
  if (result.isError)
    return (
      <Alert
        type="error"
        showIcon
        title={t("costs_unavailable")}
        description={t("costs_retry")}
        action={
          <Button
            loading={result.isFetching}
            onClick={() => void result.refetch()}
          >
            {t("reload")}
          </Button>
        }
      />
    );
  const data = result.data;
  const displayCost = (value: string | null | undefined) => {
    const formatted = formatEstimatedCost(value);
    return formatted === "未知" ? t("cost_unknown") : formatted;
  };
  return (
    <section aria-label={t("costs_title")}>
      <dl className="dashboard-kpis dashboard-cost-periods">
        {(["total", "today", "week", "month"] as const).map((key) => {
          const period = data[key];
          return (
            <div className="dashboard-kpi" key={key}>
              <dt>
                {t(`period_${key}`)}
                {period.unknown_calls > 0 && (
                  <Tag color="warning">
                    {t("unknown_calls", { count: period.unknown_calls })}
                  </Tag>
                )}
              </dt>
              <dd>
                <span>{displayCost(period.estimated_cost_cny)}</span>
              </dd>
              <dd className="dashboard-priced">
                {t("priced_calls", {
                  priced: period.priced_calls.toLocaleString(i18n.language),
                  total: period.total_calls.toLocaleString(i18n.language)
                })}
                {period.unknown_calls > 0 &&
                  period.estimated_cost_cny !== null && (
                    <span>{t("partial_cost")}</span>
                  )}
              </dd>
            </div>
          );
        })}
      </dl>
      {data.by_purpose && (
        <div className="dashboard-cost-purposes">
          <Space wrap>
            {data.by_purpose.map(({ purpose, total }) => (
              <span key={purpose}>
                {t("purpose_cost", {
                  purpose: t(`purpose_${purpose}`),
                  amount: displayCost(total.estimated_cost_cny),
                  calls: total.total_calls
                })}
                {total.unknown_calls
                  ? t("unknown_calls_suffix", { count: total.unknown_calls })
                  : ""}
              </span>
            ))}
          </Space>
        </div>
      )}
      <div className="dashboard-cost-basis">
        <p>{t("cost_basis")}</p>
        <Tooltip
          title={t("pricing_details", {
            version: data.pricing_version,
            until: data.pricing_valid_until
          })}
        >
          <Button type="link" size="small">
            {t("pricing_basis")}
          </Button>
        </Tooltip>
        <Button
          type="text"
          size="small"
          aria-label={t("costs_refresh")}
          icon={<RotateCwIcon />}
          loading={result.isFetching}
          onClick={() => void result.refetch()}
        />
      </div>
    </section>
  );
}
