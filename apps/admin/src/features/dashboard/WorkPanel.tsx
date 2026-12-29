import {
  useQueries,
  useQueryClient,
  type QueryFunction
} from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { hasAdminPermission } from "@tsz/shared/auth";
import type { AdminProfile } from "@tsz/types";
import type { LookupIssueCategory } from "@tsz/api-client";
import { Button, Card, EmptyState, Tag } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";
import {
  CheckCheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  GraduationCapIcon,
  InboxIcon,
  LibraryBigIcon,
  ListChecksIcon,
  MicIcon,
  SearchCheckIcon,
  SquarePenIcon,
  UsersIcon,
  type LucideIcon
} from "lucide-react";
import { useAdminTranslation } from "@/i18n";
import { api, lookupIssues } from "@/lib/auth";
import { canVisitAdminRoute } from "@/lib/adminPageRoutes";
import { serializeWordFilterSearchParams } from "@/features/dictionary/listSearchParams";
import { useLookupIssueText } from "@/features/lookup-issues/i18n";
import { useDashboardTranslation } from "./i18n";
import { WorkspaceIcon, type WorkspaceGlyph } from "./WorkspaceIcon";

type Scope = "mine" | "team";
type Shortcut<Icon = WorkspaceGlyph> = {
  path: string;
  label: string;
  icon: Icon;
};
type QueueFirst =
  | { kind: "lookup"; term?: string | null; category: LookupIssueCategory }
  | { kind: "wordlist"; name: string }
  | { kind: "teacher"; submittedAt: string };

type Queue = Shortcut<LucideIcon> & {
  scope: Scope;
  status: string;
  processing?: boolean;
  onOpen?: () => void;
  load: QueryFunction<{ total: number; first?: QueueFirst }>;
};

function FirstItem({ first }: { first?: QueueFirst }) {
  const { t, i18n } = useDashboardTranslation();
  const { t: issue } = useLookupIssueText();
  if (!first) return <>—</>;
  if (first.kind === "wordlist") {
    return (
      <span className="dashboard-preview-text" title={first.name}>
        {first.name || "—"}
      </span>
    );
  }
  if (first.kind === "lookup") {
    return (
      <>
        {first.term && (
          <span
            className="dashboard-preview-text dashboard-term"
            lang="en"
            title={first.term}
          >
            {first.term}
          </span>
        )}
        <span className="dashboard-category">{issue(first.category)}</span>
      </>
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

export function WorkPanel({ profile }: { profile: AdminProfile }) {
  const { t, i18n } = useDashboardTranslation();
  const { t: nav } = useAdminTranslation();
  const { t: issue } = useLookupIssueText();
  const [search, setSearch] = useSearchParams();
  const client = useQueryClient();
  const canLookup = hasAdminPermission(profile, "words.edit");
  const canReview = hasAdminPermission(profile, "wordlists.review");
  const canVerify = hasAdminPermission(profile, "teacherapply.review");
  const queues: Queue[] = [];
  if (canLookup) {
    for (const [status, icon] of [
      ["verification", SearchCheckIcon],
      ["in_progress", SquarePenIcon],
      ["pending", InboxIcon]
    ] as const) {
      const mine = status !== "pending";
      queues.push({
        path: `/lexicon-next/lookup-issues?status=${status}${mine ? "&mine=1" : ""}`,
        label: nav("nav_lookup_issues"),
        icon,
        status: issue(status),
        processing: status === "in_progress",
        scope: mine ? "mine" : "team",
        load: async () => {
          const { items, pagination } = await lookupIssues.list({
            status,
            ...(mine && { assignee_id: profile.id }),
            page: 1,
            page_size: 1
          });
          const item = items[0];
          return {
            total: pagination.total,
            first: item && {
              kind: "lookup",
              term: item.term?.trim() || item.headword,
              category: item.category
            }
          };
        }
      });
    }
  }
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
          queryKey: [
            "admin-wordlists",
            profile.id,
            "management",
            { page: 1, page_size: 20, review_state: "pending" }
          ],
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
        profile.id,
        profile.permission_version,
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
  const requested = search.get("scope");
  const scope =
    canLookup && (requested === "mine" || requested === "team")
      ? requested
      : "all";
  const rows = queues.map((queue, i) => ({ ...queue, result: results[i]! }));
  const empty = rows.every(
    ({ result }) => result.isSuccess && result.data.total === 0
  );
  const visible = rows.filter(
    ({ scope: owner, result }) =>
      (scope === "all" || owner === scope) &&
      (!result.isSuccess || result.data.total > 0)
  );
  function countFor(filter: Scope | "all") {
    const matching = rows.filter(
      (row) => filter === "all" || row.scope === filter
    );
    if (matching.some((row) => row.result.isError)) return "—";
    if (matching.some((row) => row.result.isPending)) return "…";
    return matching.reduce(
      (sum, row) => sum + (row.result.data?.total ?? 0),
      0
    );
  }
  const total = countFor(scope);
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
  if (!canLookup)
    add(
      "/lexicon-next/lookup-issues",
      nav("nav_lookup_issues"),
      SearchCheckIcon
    );
  if (!canReview) add("/reviews", nav("nav_wordlist_reviews"), ListChecksIcon);
  if (!canVerify)
    add("/teacher-applications", nav("nav_teacher_reviews"), GraduationCapIcon);
  if (!canLookup) add("/users", nav("nav_users"), UsersIcon);
  add("/sentences", nav("nav_sentences"), "sentences");
  add("/voices", nav("nav_voice"), "voice");
  if (hasAdminPermission(profile, "speech.global_dubbing") && !canLookup) {
    add("/voices/library", nav("nav_voices"), MicIcon);
  }
  add("/wordlists", nav("nav_wordlists_entries"), "wordlists");
  if (!links.length && !queues.length) return null;

  return (
    <section
      className={`dashboard-work${empty || !links.length ? " dashboard-work-wide" : ""}`}
      data-compact={
        (!empty && visible.length <= 2 && links.length >= 3) || undefined
      }
      aria-label={t("operations")}
    >
      {queues.length > 0 &&
        (empty ? (
          <Card className="dashboard-clear">
            <span className="dashboard-queue-clear" role="status">
              <CheckCheckIcon aria-hidden="true" />
              {t("queue_empty")}
            </span>
          </Card>
        ) : (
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
                    className={
                      canLookup && !failed ? "sr-only" : "dashboard-total"
                    }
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
              extra={
                canLookup && (
                  <Segmented<Scope | "all">
                    className="dashboard-switch dashboard-scopes"
                    data-view={scope}
                    aria-label={t("queue_scope")}
                    options={(["all", "mine", "team"] as const).map(
                      (value) => ({
                        value,
                        label: (
                          <>
                            {t(value)}
                            <span className="dashboard-scope-count">
                              {countFor(value).toLocaleString(i18n.language)}
                            </span>
                          </>
                        )
                      })
                    )}
                    value={scope}
                    onChange={(value) => {
                      const next = new URLSearchParams(search);
                      if (value === "all") next.delete("scope");
                      else next.set("scope", value);
                      setSearch(next, { replace: true });
                    }}
                  />
                )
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
        ))}
      {links.length > 0 && (
        <Card
          role="region"
          aria-labelledby="entries-title"
          className="dashboard-shortcuts"
          title={
            <h2 className="dashboard-panel-title" id="entries-title">
              {canLookup || canCreate ? t("workspaces") : t("shortcuts")}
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
