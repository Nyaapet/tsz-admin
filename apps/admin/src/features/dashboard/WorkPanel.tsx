import {
  initialReviewQuery,
  reviewQueueKey
} from "@/features/wordlists/reviewQuery";
import {
  useQueries,
  useQueryClient,
  type QueryFunction
} from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { hasAdminPermission } from "@tsz/shared/auth";
import type { AdminProfile } from "@tsz/types";
import { Button, Card, EmptyState, Tag } from "@tsz/ui/admin/display";
import {
  ChevronRightIcon,
  CircleAlertIcon,
  GraduationCapIcon,
  LibraryBigIcon,
  ListChecksIcon,
  MicIcon,
  UsersIcon,
  type LucideIcon
} from "lucide-react";
import { useAdminTranslation } from "@/i18n";
import { api } from "@/lib/auth";
import { canVisitAdminRoute } from "@/lib/adminPageRoutes";
import { serializeWordFilterSearchParams } from "@/features/dictionary/listSearchParams";
import { useDashboardTranslation } from "./i18n";
import { WorkspaceIcon, type WorkspaceGlyph } from "./WorkspaceIcon";

type Shortcut<Icon = WorkspaceGlyph> = {
  path: string;
  label: string;
  icon: Icon;
};
type QueueFirst =
  { kind: "wordlist"; name: string } | { kind: "teacher"; submittedAt: string };

type Queue = Shortcut<LucideIcon> & {
  scope: "team";
  status: string;
  processing?: boolean;
  onOpen?: () => void;
  load: QueryFunction<{ total: number; first?: QueueFirst }>;
};

function FirstItem({ first }: { first?: QueueFirst }) {
  const { t, i18n } = useDashboardTranslation();
  if (!first) return <>—</>;
  if (first.kind === "wordlist") {
    return (
      <span className="dashboard-preview-text" title={first.name}>
        {first.name || "—"}
      </span>
    );
  }
  const submitted = new Date(first.submittedAt);
  if (Number.isNaN(submitted.getTime())) return <>—</>;
  const timeZone = "Asia/Shanghai";
  const day = new Intl.DateTimeFormat(i18n.language, {
    timeZone,
    dateStyle: "medium"
  });
  const time = submitted.toLocaleTimeString(i18n.language, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const date =
    day.format(submitted) === day.format(new Date())
      ? t("today_time", { time })
      : `${day.format(submitted)} ${time}`;
  return <time dateTime={first.submittedAt}>{t("submitted", { date })}</time>;
}

export function useWorkQueues(profile: AdminProfile | null) {
  const { t } = useDashboardTranslation();
  const { t: nav } = useAdminTranslation();
  const client = useQueryClient();
  const canReview =
    !!profile && hasAdminPermission(profile, "wordlists.review");
  const canVerify = hasAdminPermission(profile, "teacherapply.review");
  const queues: Queue[] = [];
  if (canReview)
    queues.push({
      path: "/reviews",
      label: nav("nav_wordlist_reviews"),
      status: t("pending_review"),
      icon: ListChecksIcon,
      scope: "team",
      // 只刷新工作台指向的待审首页，保留词表管理的统计缓存与普通返回行为。
      onOpen: () =>
        void client.invalidateQueries({
          queryKey: reviewQueueKey(profile.id, initialReviewQuery),
          exact: true,
          refetchType: "none"
        }),
      load: async ({ signal }) => {
        const { items, pagination } = await api.wordlists.management(
          { page: 1, page_size: 1, review_state: "pending" },
          { signal }
        );
        return {
          total: pagination.total,
          first: items[0] && { kind: "wordlist", name: items[0].wordlist.name }
        };
      }
    });
  if (canVerify)
    queues.push({
      path: "/teacher-applications",
      label: t("teachers"),
      status: t("pending_verification"),
      icon: GraduationCapIcon,
      scope: "team",
      load: async () => {
        const { total, items } = await api.teacherCertification.list(
          1,
          1,
          "pending"
        );
        // 不把姓名、联系方式或申请内容带进首页缓存。
        return {
          total,
          first: items[0] && {
            kind: "teacher",
            submittedAt: items[0].submitted_at
          }
        };
      }
    });

  const results = useQueries({
    queries: queues.map((queue) => ({
      queryKey: [
        "admin-dashboard",
        profile?.id,
        profile?.permission_version,
        "queue",
        queue.path
      ],
      // 仅支持取消的请求读取 signal，其他计数请求在重新挂载时可继续复用。
      queryFn: queue.load,
      retry: false,
      gcTime: 0,
      staleTime: 0
    }))
  });
  const rows = queues.map((queue, i) => ({ ...queue, result: results[i]! }));
  const allClear =
    rows.length > 0 &&
    rows.every(({ result }) => result.isSuccess && result.data.total === 0);
  return { rows, allClear, canReview, canVerify };
}

export function WorkPanel({
  profile,
  queues
}: {
  profile: AdminProfile;
  queues: ReturnType<typeof useWorkQueues>;
}) {
  const { t, i18n } = useDashboardTranslation();
  const { t: nav } = useAdminTranslation();
  const { rows, allClear, canReview, canVerify } = queues;
  const showQueue = rows.length > 0 && !allClear;
  const visible = rows.filter(
    ({ result }) => !result.isSuccess || result.data.total > 0
  );
  const total = rows.some((row) => row.result.isError)
    ? "—"
    : rows.some((row) => row.result.isPending)
      ? "…"
      : rows.reduce((sum, row) => sum + (row.result.data?.total ?? 0), 0);
  const failed = total === "—";

  const links: Shortcut[] = [];
  function add(path: string, label: string, icon: WorkspaceGlyph) {
    if (canVisitAdminRoute(profile, path)) links.push({ path, label, icon });
  }
  const canCreate = canVisitAdminRoute(profile, "/lexicon-next/new");
  if (canCreate) {
    const filters = serializeWordFilterSearchParams({
      createdBy: profile.id,
      status: "draft"
    });
    links.push({
      path: `/lexicon-next?${filters}`,
      label: t("drafts"),
      icon: "drafts"
    });
  } else add("/lexicon-next", nav("nav_lexicon_next"), LibraryBigIcon);
  add("/lexicon-next/studio", nav("nav_lexicon_studio"), "studio");
  if (!canReview) add("/reviews", nav("nav_wordlist_reviews"), ListChecksIcon);
  if (!canVerify)
    add("/teacher-applications", nav("nav_teacher_reviews"), GraduationCapIcon);
  const canEditLexicon = hasAdminPermission(profile, "words.edit");
  if (!canEditLexicon) add("/users", nav("nav_users"), UsersIcon);
  add("/sentences", nav("nav_sentences"), "sentences");
  add("/voices", nav("nav_voice"), "voice");
  if (hasAdminPermission(profile, "speech.global_dubbing") && !canEditLexicon) {
    add("/voices/library", nav("nav_voices"), MicIcon);
  }
  add("/wordlists", nav("nav_wordlists_entries"), "wordlists");
  if (!links.length && !showQueue) return null;

  return (
    <section
      className={`dashboard-work${!showQueue || !links.length ? " dashboard-work-wide" : ""}`}
      data-compact={
        (showQueue && visible.length <= 2 && links.length >= 3) || undefined
      }
      aria-label={t("operations")}
    >
      {showQueue && (
        <div className="dashboard-queue">
          <Card
            role="region"
            aria-labelledby="queue-title"
            title={
              <div className="dashboard-queue-title">
                <h2 id="queue-title" className="dashboard-panel-title">
                  {t("queue")}
                </h2>
                <span
                  className="dashboard-total"
                  role="status"
                  data-failed={failed || undefined}
                >
                  {failed ? (
                    <>
                      <CircleAlertIcon aria-hidden="true" />
                      {t("queue_failed")}
                    </>
                  ) : typeof total === "number" ? (
                    t("queue_count", { count: total })
                  ) : (
                    "…"
                  )}
                </span>
              </div>
            }
          >
            {!visible.length ? (
              <EmptyState
                className="dashboard-queue-empty"
                title={t("queue_empty")}
              />
            ) : (
              <>
                <div className="dashboard-queue-head" aria-hidden="true">
                  <span>{t("item")}</span>
                  <span>{t("status")}</span>
                  <span className="dashboard-preview">{t("first")}</span>
                  <span>{t("scope")}</span>
                  <span>{t("quantity")}</span>
                </div>
                <div className="dashboard-links">
                  {visible.map(
                    ({
                      path,
                      label,
                      icon: Icon,
                      scope: owner,
                      processing,
                      status,
                      onOpen,
                      result
                    }) => (
                      <div key={path} className="dashboard-row">
                        <Link
                          to={path}
                          onClick={onOpen}
                          className="dashboard-link"
                        >
                          <span className="dashboard-queue-label">
                            <span className="dashboard-link-icon">
                              <Icon aria-hidden="true" />
                            </span>
                            <strong>{label}</strong>
                          </span>
                          <Tag color={processing ? "processing" : "warning"}>
                            {status}
                          </Tag>
                          <span
                            className="dashboard-preview"
                            data-error={result.isError || undefined}
                          >
                            {result.isError ? (
                              t("read_failed")
                            ) : result.isPending ? (
                              <span className="dashboard-placeholder" />
                            ) : (
                              <FirstItem first={result.data.first} />
                            )}
                          </span>
                          <span className="dashboard-scope">{t(owner)}</span>
                          <span className="dashboard-link-count">
                            {result.isError ? (
                              "—"
                            ) : result.isPending ? (
                              <span className="dashboard-placeholder" />
                            ) : (
                              result.data.total.toLocaleString(i18n.language)
                            )}
                          </span>
                          {!result.isError && (
                            <ChevronRightIcon aria-hidden="true" />
                          )}
                        </Link>
                        {result.isError && (
                          <Button
                            size="small"
                            type="link"
                            loading={result.isFetching}
                            aria-label={t("retry_queue", {
                              name: `${label} · ${status}`
                            })}
                            onClick={() => void result.refetch()}
                          >
                            {t("retry")}
                          </Button>
                        )}
                      </div>
                    )
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
      {links.length > 0 && (
        <Card
          role="region"
          aria-labelledby="entries-title"
          className="dashboard-shortcuts"
          title={
            <h2 className="dashboard-panel-title" id="entries-title">
              {canCreate ? t("workspaces") : t("shortcuts")}
            </h2>
          }
          extra={
            canCreate && (
              <Link className="dashboard-more" to="/lexicon-next">
                {t("manage_lexicon")}
                <ChevronRightIcon aria-hidden="true" />
              </Link>
            )
          }
        >
          <div className="dashboard-links">
            {links.map(({ path, label, icon: Icon }) => (
              <Link key={path} className="dashboard-link" to={path}>
                <WorkspaceIcon icon={Icon} />
                <strong>{label}</strong>
                <ChevronRightIcon aria-hidden="true" />
              </Link>
            ))}
          </div>
        </Card>
      )}
    </section>
  );
}
