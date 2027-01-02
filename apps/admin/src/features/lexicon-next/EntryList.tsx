import {
  HighlightedText,
  createHighlightPattern
} from "@nyaapet/ui/admin/controls";
import { PartOfSpeechAbbreviation } from "@/features/dictionary/part-of-speech/PartOfSpeechAbbreviation";
import {
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  Navigate,
  UNSAFE_DataRouterContext,
  useLocation,
  useNavigate,
  useSearchParams
} from "react-router-dom";
import {
  ChevronDownIcon,
  Clock3Icon,
  EyeIcon,
  Link2Icon,
  PenLineIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  Undo2Icon
} from "lucide-react";
import dayjs from "dayjs";
import { HttpError } from "@tsz/api-client";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import {
  Alert,
  Button,
  Card,
  PageHeader,
  Space,
  Tag,
  Typography,
  RetryAlert
} from "@nyaapet/ui/admin/display";
import { Form } from "@nyaapet/ui/admin/forms";
import {
  App,
  Dropdown,
  Modal,
  Popover,
  Tooltip,
  pendingModalProps
} from "@nyaapet/ui/admin/overlays";
import type {
  CefrLevel,
  EntryAnnotationConflict,
  NextListCommand,
  NextWorkspaceEntry,
  NextWorkspaceQuery
} from "@tsz/types";
import {
  EntryStatus,
  EntrySelectionBar,
  EntrySelectionTable,
  ENTRY_BATCH_LIMIT
} from "./EntrySelection";
import { TableEmptyState } from "@/components/TableEmptyState";
import {
  WordListTable,
  type WordColumn
} from "@/features/dictionary/WordListTable";
import { WordListNames } from "@/features/dictionary/WordListNames";
import { WordListFilters } from "@/features/dictionary/WordListFilters";
import { EntryAnnotationModal } from "@/features/dictionary/EntryAnnotationModal";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { entryNameLabel } from "@/features/dictionary/presentation";
import { annotationForbiddenMessage } from "@/features/dictionary/annotationPermission";
import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";
import {
  parseWordListSearchParams,
  serializeWordListSearchParams
} from "@/features/dictionary/listSearchParams";
import {
  toListQuery,
  type WordFilterValues
} from "@/features/dictionary/listQuery";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import {
  createPartOfSpeechLookup,
  localizedCatalogName
} from "@/features/dictionary/part-of-speech/catalog";
import { useAdminTranslation } from "@/i18n";
import { useAuthStore } from "@/lib/auth";
import { CEFR_LEVELS, cefrColor } from "@/features/dictionary/labels";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { useLexiconLanguages } from "./LanguageSelection";
import { EntryReferencesDrawer } from "./EntryReferencesDrawer";
import { useListPublication } from "./useListPublication";
import { adminAuthorizationIdentity } from "@/lib/adminAuthorization";
import "@/features/dictionary/smart-dictionary.css";
import "@/features/dictionary/word-list-controls.css";
import "./entry-list.css";

// 名称已能解释命中时不重复展示；其余按精确、前缀、包含取最相关的一个词形。
function matchingForm(row: NextWorkspaceEntry, pattern?: RegExp) {
  if (!pattern) return;
  const nameMatches =
    row.name_variants?.some(({ text }) => pattern.test(text)) ??
    pattern.test(row.headword);
  if (nameMatches) return;
  let prefix: string | undefined;
  let partial: string | undefined;
  for (const { text } of row.forms) {
    const match = pattern.exec(text);
    if (!match) continue;
    if (match[0] === text) return text;
    if (match.index === 0) prefix ??= text;
    else partial ??= text;
  }
  return prefix ?? partial;
}

function cefrLevelColor(level: string) {
  return CEFR_LEVELS.includes(level as CefrLevel)
    ? cefrColor(level as CefrLevel)
    : undefined;
}

export type ListPosition = {
  search: string;
  id: string;
  index: number;
  top: number;
  left: number;
};

type EntryListProps = {
  requests: LexiconNextRequests;
  trashMode?: boolean;
  publishingAvailable?: boolean;
  partOfSpeechCodes: string[];
  rememberPosition?: (position?: ListPosition) => void;
};

// 只在重新进入列表时消费一次。浏览器后退已有原查询，页内返回只带语言。
export function EntryList({
  savedPosition,
  ...props
}: EntryListProps & { savedPosition?: ListPosition }) {
  const location = useLocation();
  const { search: languageSearch } = useLexiconLanguages();
  const [arrival] = useState({ key: location.key, position: savedPosition });
  const { rememberPosition } = props;
  useEffect(() => {
    if (arrival.position) rememberPosition?.();
  }, [arrival, rememberPosition]);
  const position = arrival.key === location.key ? arrival.position : undefined;
  if (
    position &&
    location.search !== position.search &&
    location.search === `?${languageSearch}`
  ) {
    return (
      <Navigate
        replace
        to={{ search: position.search }}
        state={{ lexiconPosition: position }}
      />
    );
  }
  return (
    <EntryListContent
      {...props}
      position={
        location.search === position?.search
          ? position
          : location.state?.lexiconPosition
      }
    />
  );
}

function EntryListContent({
  requests,
  trashMode = false,
  publishingAvailable = false,
  partOfSpeechCodes,
  position,
  rememberPosition
}: EntryListProps & { position?: ListPosition }) {
  const { t, i18n } = useLexiconListTranslation();
  function fallbackEntryName(row: NextWorkspaceEntry) {
    return row.name_variants === undefined ? row.headword : t("unnamed_entry");
  }
  function workspaceEntryLabel(row: NextWorkspaceEntry) {
    return entryNameLabel(row.name_variants, fallbackEntryName(row));
  }
  function actionLabel(row: NextWorkspaceEntry) {
    const name = workspaceEntryLabel(row);
    if (trashMode || !row.annotation_visible) return name;
    const annotation = row.annotation?.trim();
    if (annotation) return `${name} ${annotation}`;
    const detail =
      row.gloss?.trim() || row.part_of_speech.map(posDisplayName).join(" / ");
    return detail ? `${name} · ${detail}` : name;
  }
  const { t: editorT } = useLexiconEditorTranslation();
  const {
    search: languageSearch,
    targetLanguage,
    medium,
    target
  } = useLexiconLanguages();
  const { t: shell } = useAdminTranslation();
  const { message } = App.useApp();
  const actor = useAuthStore((state) => state.profile);
  const navigate = useNavigate();
  const client = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const serialized = search.toString();
  const location = useLocation();
  const router = useContext(UNSAFE_DataRouterContext)?.router;
  const restoredKey = useRef<string>(undefined);
  const initialScroll = useRef<{ key: string; y: number }>(undefined);
  const listPage = useRef<HTMLDivElement>(null);
  const parsed = useMemo(
    () => parseWordListSearchParams(new URLSearchParams(serialized)),
    [serialized]
  );
  const filters = useMemo(() => {
    const value = { ...parsed.filters };
    delete value.targetLanguage;
    delete value.mediumLocale;
    return value;
  }, [parsed]);
  const { pageSize } = parsed;
  const page = parsed.page <= 4294967295 ? parsed.page : 1;
  const [form] = Form.useForm<WordFilterValues>();
  const preserveFormForSearch = useRef<string | undefined>(undefined);
  const [advancedExpanded, setAdvancedExpanded] = useState(
    Boolean(
      filters.kind ||
      filters.pos ||
      filters.level ||
      filters.createdBy ||
      filters.updatedBy ||
      filters.range?.some(Boolean)
    )
  );
  const advancedPanelId = useId();
  const [referenceEntry, setReferenceEntry] = useState<{
    id: string;
    label: string;
  }>();
  function openReferences(row: NextWorkspaceEntry) {
    setOpenActionRow(undefined);
    setReferenceEntry({ id: row.id, label: actionLabel(row) });
  }
  const canCreate = hasAdminPermission(actor, "words.create");
  const allowed = (
    row: NextWorkspaceEntry,
    action: "edit" | "archive" | "restore"
  ) => canAdminResourceAction(actor, "words", action, row.owner_id);
  const effective = trashMode
    ? { ...filters, status: "archived" as const }
    : filters;
  const mapped = toListQuery(
    { ...effective, headword: filters.headword ?? filters.keyword },
    page,
    pageSize
  );
  delete mapped.q;
  const languageQuery = {
    target_language: targetLanguage,
    medium_locale: medium
  };
  const withLanguages = (params: URLSearchParams) => {
    new URLSearchParams(languageSearch).forEach((value, name) =>
      params.set(name, value)
    );
    return params;
  };
  const query: NextWorkspaceQuery = {
    ...mapped,
    ...languageQuery,
    ...(filters.updatedBy ? { updated_by: filters.updatedBy } : {})
  };
  const statsQuery = { ...query };
  delete statsQuery.page;
  delete statsQuery.page_size;
  const filteredStats = Object.entries(statsQuery).some(
    ([key, value]) =>
      key !== "target_language" && key !== "medium_locale" && !!value
  );
  const result = useQuery({
    queryKey: ["admin-lexicon-next", "list", query],
    queryFn: () => requests.workspaceList(query),
    // 返回时列表可能已缩页，切换到缓存过的上一页也要重新读取。
    ...(position && { staleTime: 0 }),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const stats = useQuery({
    queryKey: ["admin-lexicon-next", "stats", statsQuery],
    queryFn: () => requests.stats(statsQuery),
    enabled: !trashMode,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const creators = useQuery({
    queryKey: ["admin-lexicon-next", "creators", languageQuery, trashMode],
    queryFn: () =>
      requests.creators({
        ...languageQuery,
        ...(trashMode ? { status: "archived" } : {})
      }),
    enabled: advancedExpanded,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const updaters = useQuery({
    queryKey: ["admin-lexicon-next", "updaters", languageQuery, trashMode],
    queryFn: () =>
      requests.updaters({
        ...languageQuery,
        ...(trashMode ? { status: "archived" } : {})
      }),
    enabled: advancedExpanded,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const catalog = usePartOfSpeechCatalog();
  const lookup = useMemo(
    () => createPartOfSpeechLookup(catalog.data),
    [catalog.data]
  );
  const posDisplayName = (code: string) => {
    const item = lookup.byCode.get(code);
    return item ? localizedCatalogName(item, i18n.language) : code;
  };
  const kindLabel = (kind: string) =>
    t(kind === "word" ? "kind_word" : "kind_phrase");
  const creatorOptions = (creators.data ?? []).map((creator) => ({
    value: creator.id,
    label: (creators.data ?? []).some(
      (other) =>
        other.id !== creator.id && other.display_name === creator.display_name
    )
      ? `${creator.display_name}（${creator.id.slice(-8)}）`
      : creator.display_name
  }));
  const updaterOptions = (updaters.data ?? []).map((updater) => ({
    value: updater.id,
    label: (updaters.data ?? []).some(
      (other) =>
        other.id !== updater.id && other.display_name === updater.display_name
    )
      ? `${updater.display_name}（${updater.id.slice(-8)}）`
      : updater.display_name
  }));
  const [selected, setSelected] = useState<Record<string, NextWorkspaceEntry>>(
    {}
  );
  const selectedRows = Object.values(selected);
  const batchAction =
    trashMode || filters.status === "archived" ? "restore" : "archive";
  const batchSelecting = batchAction === "archive" && selectedRows.length > 0;
  const [limitReached, setLimitReached] = useState(false);
  const limitWarning = limitReached
    ? t("next_selection_limit", {
        limit: ENTRY_BATCH_LIMIT,
        remaining: ENTRY_BATCH_LIMIT - selectedRows.length
      })
    : undefined;
  function clearSelection() {
    setSelected({});
    setLimitReached(false);
  }
  function exitSelection() {
    clearSelection();
    requestAnimationFrame(() => {
      const header = listPage.current?.querySelector<HTMLElement>(
        '.word-table thead [role="checkbox"]:not(:disabled)'
      );
      (
        header ??
        listPage.current?.querySelector<HTMLElement>('input[type="search"]')
      )?.focus();
    });
  }
  function removeSelection(id: string) {
    if (selectedRows.length === 1) return exitSelection();
    setLimitReached(false);
    setSelected((previous) => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }
  const [confirmation, setConfirmation] = useState<{
    request: NextListCommand;
    rows: NextWorkspaceEntry[];
    submitted?: boolean;
    opener?: HTMLElement | null;
  }>();
  const [annotationEntry, setAnnotationEntry] = useState<NextWorkspaceEntry>();
  const [annotationConflict, setAnnotationConflict] =
    useState<EntryAnnotationConflict>();
  const [annotationVersion, setAnnotationVersion] = useState(0);
  const [loadingAnnotationId, setLoadingAnnotationId] = useState<string>();
  const [openActionRow, setOpenActionRow] = useState<string>();
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<string>();
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    const preserveForm = preserveFormForSearch.current === serialized;
    preserveFormForSearch.current = undefined;
    if (preserveForm) return;
    form.resetFields();
    form.setFieldsValue({
      ...filters,
      headword: filters.headword ?? filters.keyword
    });
  }, [filters, form, serialized]);
  // 浏览器前进/后退也可能切换筛选；翻页和修改每页条数不改变选择范围。
  const selectionScope = trashMode ? "" : JSON.stringify(statsQuery);
  useEffect(() => {
    clearSelection();
    setOpenActionRow(undefined);
    // 筛选范围改变后放弃旧确认；已发出的请求仍需保留结果和原请求重试入口。
    setConfirmation((current) =>
      current?.request.action === "archive" && !current.submitted
        ? undefined
        : current
    );
  }, [
    trashMode,
    actor?.id,
    actor?.permission_version,
    target,
    medium,
    selectionScope
  ]);
  useEffect(() => {
    setLimitReached(false);
  }, [page, pageSize]);
  function applyFilters(
    values: WordFilterValues,
    { preserveForm = false } = {}
  ) {
    if (
      !preserveForm &&
      values.range?.some(Boolean) &&
      (!values.range[0]?.isValid() || !values.range[1]?.isValid())
    )
      return;
    const nextSearch = withLanguages(
      serializeWordListSearchParams(values, 1, pageSize)
    );
    if (preserveForm) {
      const nextSerialized = nextSearch.toString();
      if (nextSerialized === serialized) return;
      // 下拉框已更新表单。同步列表 URL 时保留尚未提交的输入。
      preserveFormForSearch.current = nextSerialized;
    }
    clearSelection();
    setOpenActionRow(undefined);
    setSearch(nextSearch);
  }
  function reset() {
    form.resetFields();
    applyFilters({});
  }
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-lexicon-next", "list"] }),
      ...(!trashMode
        ? [
            client.invalidateQueries({
              queryKey: ["admin-lexicon-next", "stats"]
            })
          ]
        : []),
      client.invalidateQueries({
        queryKey: ["admin-lexicon-next", "creators"]
      }),
      client.invalidateQueries({
        queryKey: ["admin-lexicon-next", "updaters"]
      }),
      client.invalidateQueries({
        queryKey: ["admin-lexicon-next", "sentence-list"]
      }),
      client.invalidateQueries({
        queryKey: ["admin-lexicon-next", "sentence"]
      }),
      client.invalidateQueries({
        queryKey: ["admin-lexicon-next", "sentence-referencing-entries"]
      })
    ]);
  }
  function begin(
    action: NextListCommand["action"],
    rows: NextWorkspaceEntry[],
    source: "row" | "batch" = "row"
  ) {
    if (batchSelecting && source === "row" && action === "archive") return;
    if (lock.current || !rows.length || rows.length > ENTRY_BATCH_LIMIT) return;
    setError(undefined);
    setConflict(false);
    setConfirmation({
      rows,
      // 菜单项随菜单销毁，取消时将焦点交还给列表中的触发按钮。
      opener:
        !trashMode && action === "archive"
          ? listPage.current?.querySelector<HTMLElement>(
              source === "row"
                ? '.word-list-more-action[aria-expanded="true"]'
                : ".lexicon-batch .ui-btn-dangerous"
            )
          : undefined,
      request: {
        request_id: crypto.randomUUID(),
        action,
        items: rows.map((row) => ({
          entry_id: row.id,
          base_revision: row.revision,
          base_lifecycle_revision: row.lifecycle_revision
        }))
      }
    });
  }
  async function openAnnotation(id: string) {
    if (lock.current) return;
    lock.current = true;
    setLoadingAnnotationId(id);
    try {
      const current = await requests.workspaceEntry(id);
      if (current.status === "archived" || !allowed(current, "edit")) {
        void message.warning(t("next_annotation_unavailable"));
        await refresh();
        return;
      }
      setError(undefined);
      setConflict(false);
      setAnnotationConflict(undefined);
      setAnnotationVersion(0);
      setAnnotationEntry(current);
    } catch (failure) {
      void message.error(
        failure instanceof Error ? failure.message : t("list_failed")
      );
    } finally {
      lock.current = false;
      setLoadingAnnotationId(undefined);
    }
  }
  const mayCommand = (
    action: NextListCommand["action"],
    rows: NextWorkspaceEntry[]
  ) =>
    rows.length > 0 &&
    rows.length <= ENTRY_BATCH_LIMIT &&
    rows.every((row) =>
      action === "delete"
        ? actor?.role === "super_admin" && row.status === "archived"
        : allowed(row, action) &&
          (action === "archive"
            ? row.status !== "archived"
            : row.status === "archived") &&
          (row.status !== "published" ||
            canAdminResourceAction(actor, "words", "publish", row.owner_id))
    );
  async function restoreFeedback(entryIds: string[]) {
    const count = entryIds.length;
    // The command has committed. A failed readback must not prompt a second restore.
    const batch = await requests.entryStates?.(entryIds).catch(() => []);
    const states = batch
      ? batch.map((row) => row.status)
      : (
          await Promise.allSettled(
            entryIds.map((id) => requests.workspaceEntry(id))
          )
        ).flatMap((result) =>
          result.status === "fulfilled" ? [result.value.status] : []
        );
    const statuses = states.filter(
      (status) => status === "draft" || status === "published"
    );
    if (!count || statuses.length !== count) {
      return count > 1
        ? t("next_restored_count", { count })
        : t("next_restored");
    }
    if (count === 1) {
      return t(
        statuses[0] === "published" ? "next_restored_published" : "restored"
      );
    }
    const published = statuses.filter(
      (status) => status === "published"
    ).length;
    return t("next_restored_status_counts", {
      count,
      drafts: count - published,
      published
    });
  }
  async function submit() {
    if (
      !confirmation ||
      lock.current ||
      conflict ||
      !mayCommand(confirmation.request.action, confirmation.rows)
    )
      return;
    lock.current = true;
    setConfirmation({ ...confirmation, submitted: true });
    setPending(true);
    setError(undefined);
    try {
      const result = await requests.command(confirmation.request);
      const { action } = confirmation.request;
      clearSelection();
      setConfirmation(undefined);
      void message.success(
        action === "restore"
          ? await restoreFeedback(result.entry_ids)
          : t(action === "archive" ? "archived" : "deleted")
      );
      await refresh();
    } catch (failure) {
      const deterministic =
        failure instanceof HttpError && failure.status < 500;
      setConflict(deterministic);
      setError(deterministic ? failure.message : t("next_command_unknown"));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const rows = result.data?.items ?? [];
  const publication = useListPublication(
    rows,
    publishingAvailable && !result.isFetching && !result.isError
      ? requests.entryStates
      : undefined,
    medium,
    adminAuthorizationIdentity(actor),
    result.dataUpdatedAt
  );
  function openEntry(row: NextWorkspaceEntry, preview = false) {
    if (rememberPosition) {
      const index = rows.indexOf(row);
      const button =
        listPage.current?.querySelectorAll<HTMLElement>("[data-entry-open]")[
          index
        ];
      rememberPosition({
        search: location.search,
        id: row.id,
        index,
        top: button?.getBoundingClientRect().top ?? 0,
        left: button?.closest(".word-table-scroll")?.scrollLeft ?? 0
      });
    }
    navigate(
      `/lexicon-next/${row.id}?${languageSearch}${preview ? "&step=preview" : ""}`
    );
  }
  const lastPage = Math.max(1, result.data?.pagination.total_pages ?? 1);
  const pastEnd =
    !trashMode && result.isSuccess && page > lastPage && !rows.length;
  useLayoutEffect(() => {
    if (!result.isSuccess || result.fetchStatus !== "idle") return;
    // 归档、直接打开旧链接和编辑返回都可能遇到已消失的末页。
    if (pastEnd) {
      // 新筛选已导航但尚未渲染时，旧页的响应不能覆盖用户操作。
      if (
        router &&
        (router.state.location.key !== location.key ||
          router.state.navigation.state !== "idle")
      )
        return;
      const next = new URLSearchParams(search);
      if (lastPage === 1) next.delete("page");
      else next.set("page", String(lastPage));
      preserveFormForSearch.current = next.toString();
      setSearch(next, {
        replace: true,
        state: position && {
          lexiconPosition: { ...position, index: pageSize - 1 }
        }
      });
      return;
    }
    if (!position || restoredKey.current === location.key) return;
    if (!publication.pending) restoredKey.current = location.key;
    const index = result.data.items.findIndex((row) => row.id === position.id);
    const buttons =
      listPage.current?.querySelectorAll<HTMLElement>("[data-entry-open]");
    if (!buttons?.length) return;
    const target =
      buttons[
        index >= 0 ? index : Math.min(position.index, buttons.length - 1)
      ]!;
    // 先定位，再校正异步标签引起的行高变化；用户已接手时不抢回焦点或滚动。
    const initial = initialScroll.current;
    if (initial?.key === location.key) {
      if (
        publication.pending ||
        document.activeElement !== target ||
        window.scrollY !== initial.y
      )
        return;
    } else {
      if (listPage.current?.contains(document.activeElement)) return;
      target.focus({ preventScroll: true });
      const scroll = target.closest(".word-table-scroll");
      if (scroll) scroll.scrollLeft = position.left;
    }
    const delta = target.getBoundingClientRect().top - position.top;
    if (delta) window.scrollBy(0, delta);
    initialScroll.current = { key: location.key, y: window.scrollY };
  }, [
    position,
    location.key,
    result.isSuccess,
    result.fetchStatus,
    result.data,
    publication.pending,
    pastEnd,
    lastPage,
    router,
    pageSize,
    search,
    setSearch
  ]);
  const wordPattern = createHighlightPattern(
    trashMode ? undefined : query.headword
  );
  const glossPattern = createHighlightPattern(
    trashMode ? undefined : query.gloss
  );
  const columns: WordColumn<NextWorkspaceEntry>[] = [
    {
      key: "status",
      desktopWidth: 110,
      title: t("column_entry_status"),
      width: 84,
      fixed: "left",
      wideOnly: true,
      defaultVisible: !trashMode,
      render: (row) =>
        trashMode ? (
          <Tag color={row.status === "published" ? "success" : "default"}>
            {t(`status_${row.status}`)}
          </Tag>
        ) : (
          <EntryStatus status={row.status} />
        )
    },
    {
      key: "label",
      desktopWidth: 209,
      title: t("entry_name"),
      width: 180,
      fixed: "left",
      ellipsis: true,
      render: (row) => {
        const form = matchingForm(row, wordPattern);
        return (
          <>
            <WordListNames
              fallbackName={fallbackEntryName(row)}
              variants={row.name_variants}
              annotation={row.annotation_visible ? row.annotation : null}
              kindLabel={kindLabel(row.kind)}
              showDialectLabel={!trashMode}
              renderName={
                wordPattern && row.name_variants?.length !== 0
                  ? (text) => (
                      <HighlightedText
                        query={wordPattern}
                        className="lexicon-search-hit"
                      >
                        {text}
                      </HighlightedText>
                    )
                  : undefined
              }
            />
            {form && (
              <div className="lexicon-matched-form">
                {t("next_matched_form")}
                <span className="tsz-words">
                  {
                    <HighlightedText
                      query={wordPattern}
                      className="lexicon-search-hit"
                    >
                      {form}
                    </HighlightedText>
                  }
                </span>
              </div>
            )}
            {publication.changes.has(row.id) && (
              <Tag className="lexicon-change-tag" color="warning">
                <Clock3Icon aria-hidden="true" />
                {t(
                  publication.changes.get(row.id) === "changed"
                    ? "unpublished_changes"
                    : "next_changes_unknown"
                )}
              </Tag>
            )}
          </>
        );
      }
    },
    {
      key: "kind",
      desktopWidth: 103,
      title: t("column_entry_kind"),
      width: 76,
      wideOnly: true,
      render: (row) => (
        <span className="word-list-type">{kindLabel(row.kind)}</span>
      )
    },
    {
      key: "gloss",
      title: t("column_common_meaning"),
      width: 180,
      wideOnly: true,
      ellipsis: true,
      render: (row) =>
        row.gloss ? (
          <Popover
            trigger="click"
            placement="bottomLeft"
            content={
              <section
                aria-label={t("next_gloss_details")}
                className="lexicon-next-gloss-details"
              >
                {
                  <HighlightedText
                    query={glossPattern}
                    className="lexicon-search-hit"
                  >
                    {row.gloss}
                  </HighlightedText>
                }
              </section>
            }
          >
            <Button
              type="text"
              size="small"
              className="lexicon-next-gloss-trigger"
              aria-label={t("next_gloss_expand", {
                label: actionLabel(row)
              })}
            >
              <span>
                {
                  <HighlightedText
                    query={glossPattern}
                    className="lexicon-search-hit"
                  >
                    {row.gloss}
                  </HighlightedText>
                }
              </span>
            </Button>
          </Popover>
        ) : (
          <span className="word-list-empty-value">—</span>
        )
    },
    {
      key: "pos_list",
      desktopWidth: 118,
      title: t("pos"),
      width: 100,
      wideOnly: true,
      render: (row) => (
        <Space
          size={[4, 4]}
          wrap
          className={trashMode ? undefined : "lexicon-pos"}
        >
          {row.part_of_speech.map((code) => (
            <Tooltip
              key={code}
              title={lookup.byCode.has(code) ? posDisplayName(code) : undefined}
            >
              <Tag>
                <PartOfSpeechAbbreviation lookup={lookup} code={code} />
              </Tag>
            </Tooltip>
          ))}
        </Space>
      )
    },
    {
      key: "levels",
      desktopWidth: 123,
      title: t("column_meaning_level"),
      width: 80,
      wideOnly: true,
      render: (row) =>
        row.levels?.length ? (
          <Space size={trashMode ? 4 : 5} wrap>
            {row.levels.map((level) => (
              <Tag
                key={level}
                color={cefrLevelColor(level)}
                data-level={trashMode ? undefined : level}
                className={trashMode ? undefined : "lexicon-level"}
              >
                {trashMode ? level : <span>{level}</span>}
              </Tag>
            ))}
          </Space>
        ) : (
          <span>-</span>
        )
    },
    {
      key: "updated_at",
      desktopWidth: 178,
      title: t("updated_at"),
      width: 165,
      wideOnly: true,
      render: (row) => dayjs(row.updated_at).format("YYYY-MM-DD HH:mm")
    },
    {
      key: "updated_by_name",
      title: t("updated_by"),
      width: 140,
      wideOnly: true,
      ellipsis: true,
      defaultVisible: false,
      render: (row) => row.updated_by_name
    },
    {
      key: "created_at",
      title: t("created_at"),
      width: 150,
      wideOnly: true,
      defaultVisible: false,
      render: (row) => dayjs(row.created_at).format("YYYY-MM-DD HH:mm")
    },
    {
      key: "created_by_name",
      title: t("creator"),
      width: 140,
      wideOnly: true,
      ellipsis: true,
      defaultVisible: false,
      render: (row) => row.created_by_name
    },
    {
      key: "references",
      title: t("column_related_items"),
      width: 80,
      wideOnly: true,
      defaultVisible: false,
      render: (row) => (
        <Button
          type="link"
          size="small"
          aria-label={t("next_check_references_label", {
            label: actionLabel(row)
          })}
          onClick={() => openReferences(row)}
        >
          {t("next_check_references")}
        </Button>
      )
    },
    {
      key: "action",
      desktopWidth: i18n.language.startsWith("en") ? 204 : 170,
      title: t("actions"),
      width: 190,
      fixed: "right",
      render: (row, narrow) => (
        <div className="word-list-row-actions">
          <div className="word-list-primary-actions">
            {row.status === "archived" && (
              <Button
                type="link"
                size="small"
                className="word-list-row-action"
                aria-label={t("restore_label", {
                  label: `「${workspaceEntryLabel(row)}」`
                })}
                disabled={!allowed(row, "restore") || pending}
                onClick={() => begin("restore", [row])}
              >
                {t("restore")}
              </Button>
            )}
            <Button
              type={row.status === "archived" ? "text" : "link"}
              size="small"
              className="word-list-row-action"
              data-entry-open=""
              onClick={() => openEntry(row)}
            >
              {t(
                row.status === "archived" || !allowed(row, "edit")
                  ? "action_view"
                  : row.status === "published"
                    ? "action_edit"
                    : "action_create"
              )}
            </Button>
            {!narrow && publication.changes.get(row.id) === "changed" && (
              <Button
                type="link"
                size="small"
                className="word-list-row-action"
                onClick={() => openEntry(row, true)}
              >
                {t("next_preview")}
              </Button>
            )}
          </div>
          <Dropdown
            trigger={["hover", "click"]}
            placement="bottomRight"
            open={openActionRow === row.id}
            onOpenChange={(open) => {
              // 快速点击菜单项后，延迟的悬停回调可能晚于确认框打开。
              if (
                open &&
                !trashMode &&
                (confirmation || referenceEntry || annotationEntry)
              )
                return;
              setOpenActionRow((current) =>
                open ? row.id : current === row.id ? undefined : current
              );
            }}
            classNames={{
              root: trashMode
                ? "word-list-action-menu"
                : "word-list-action-menu lexicon-row-menu"
            }}
            menu={{
              onClick: () => setOpenActionRow(undefined),
              items: [
                ...(narrow && publication.changes.get(row.id) === "changed"
                  ? [
                      {
                        key: "preview",
                        label: t("next_preview"),
                        icon: <EyeIcon />,
                        onClick: () => openEntry(row, true)
                      }
                    ]
                  : []),
                ...(row.annotation_visible &&
                row.status !== "archived" &&
                allowed(row, "edit")
                  ? [
                      {
                        key: "annotation",
                        label: t("annotation"),
                        icon: <PenLineIcon />,
                        onClick: () => void openAnnotation(row.id)
                      }
                    ]
                  : []),
                ...(row.status === "archived"
                  ? [
                      {
                        key: "delete",
                        label: t("delete"),
                        danger: true,
                        icon: <Trash2Icon />,
                        disabled: actor?.role !== "super_admin" || pending,
                        onClick: () => begin("delete", [row])
                      }
                    ]
                  : []),
                {
                  key: "references",
                  label: t("next_check_references"),
                  icon: trashMode ? undefined : <Link2Icon />,
                  onClick: () => openReferences(row)
                },
                ...(row.status !== "archived"
                  ? [
                      { type: "divider" as const, key: "archive-divider" },
                      {
                        key: "lifecycle",
                        label: t(
                          batchSelecting ? "next_archive_from_batch" : "archive"
                        ),
                        danger: true,
                        icon: <Trash2Icon />,
                        disabled:
                          batchSelecting ||
                          !mayCommand("archive", [row]) ||
                          pending,
                        onClick: () => begin("archive", [row])
                      }
                    ]
                  : [])
              ]
            }}
          >
            <Button
              type="text"
              size="small"
              className="word-list-more-action"
              aria-label={t("next_more_actions", {
                label: actionLabel(row)
              })}
              aria-haspopup="menu"
              aria-expanded={openActionRow === row.id}
              onFocus={(event) => {
                // 鼠标按下时即将触发 click，只有键盘移焦需要提前展开。
                if (
                  !trashMode &&
                  (confirmation || event.currentTarget.matches(":active"))
                )
                  return;
                if (
                  event.relatedTarget instanceof HTMLElement &&
                  event.relatedTarget.closest('[role="menu"]')
                )
                  return;
                setOpenActionRow(row.id);
              }}
              loading={loadingAnnotationId === row.id}
            >
              {t("next_more")}
              <ChevronDownIcon />
            </Button>
          </Dropdown>
        </div>
      )
    }
  ];
  const filtered = Object.entries(filters).some(
    ([key, value]) => value && !(trashMode && key === "status")
  );
  const reviewArchive = confirmation?.request.action === "archive";
  const ResultsPanel = trashMode ? "section" : Card;
  const trashLink = (
    <Link
      className="word-list-table-extra-action"
      to={`${trashMode ? "/lexicon-next" : "/lexicon-next/trash"}${languageSearch ? `?${languageSearch}` : ""}`}
    >
      {trashMode ? <Undo2Icon /> : <Trash2Icon />}
      {trashMode ? shell("nav_lexicon_next") : t("view_trash")}
    </Link>
  );
  return (
    <div
      ref={listPage}
      className={`admin-list-page word-list-page ${trashMode ? "word-list-page--trash" : "word-list-page--library lexicon-library"}`}
    >
      {referenceEntry && (
        <EntryReferencesDrawer
          key={referenceEntry.id}
          entry={referenceEntry}
          languageSearch={languageSearch}
          load={requests.inboundReferences}
          onClose={() => setReferenceEntry(undefined)}
        />
      )}
      <PageHeader
        className="word-list-heading"
        title={trashMode ? t("status_archived") : shell("nav_lexicon_next")}
        actions={
          <Space wrap size={trashMode ? "small" : 12}>
            {!trashMode && hasAdminPermission(actor, "words.edit") && (
              <Link className="ui-btn" to="/lexicon-next/studio">
                <SparklesIcon aria-hidden="true" />
                {shell("nav_lexicon_studio")}
              </Link>
            )}
            {result.isError && trashLink}
            {!trashMode && canCreate && (
              <Button
                type="primary"
                icon={<PlusIcon />}
                onClick={() => navigate(`/lexicon-next/new?${languageSearch}`)}
              >
                {t("create")}
              </Button>
            )}
          </Space>
        }
      >
        {!trashMode && (
          <Space size={16} wrap className="word-list-stats">
            {filteredStats && (
              <Typography.Text type="secondary">
                {t("next_filtered_scope")}
              </Typography.Text>
            )}
            {(["today", "month"] as const).map((key) => (
              <Typography.Text key={key} type="secondary">
                {t(`next_${key}_stat`)}
                <Typography.Text strong>
                  {stats.data?.[key] ?? "-"}
                </Typography.Text>
              </Typography.Text>
            ))}
          </Space>
        )}
      </PageHeader>
      <WordListFilters
        form={form}
        filters={filters}
        applyFilters={applyFilters}
        applyInstantFilters={
          trashMode
            ? undefined
            : (values) => applyFilters(values, { preserveForm: true })
        }
        trashMode={trashMode}
        advancedExpanded={advancedExpanded}
        setAdvancedExpanded={setAdvancedExpanded}
        advancedPanelId={advancedPanelId}
        kindOptions={[
          { value: "word", label: kindLabel("word") },
          { value: "phrase", label: kindLabel("phrase") }
        ]}
        partOfSpeechOptions={partOfSpeechCodes.map((value) => ({
          value,
          label: posDisplayName(value)
        }))}
        partOfSpeechCatalog={{
          isPending: false,
          isError: false,
          refetch: catalog.refetch
        }}
        creators={creators}
        creatorOptions={creatorOptions}
        updaters={updaters}
        updaterOptions={updaterOptions}
        currentAdminId={trashMode ? undefined : actor?.id}
        showLevel={!trashMode}
        kindLabel={kindLabel}
        posDisplayName={posDisplayName}
      />
      <ResultsPanel
        role="region"
        className={
          trashMode
            ? "word-list-panel word-list-results-panel"
            : "word-list-results-panel"
        }
        aria-label={t("entry_list")}
      >
        {publication.unverified && (
          <Alert
            type="warning"
            title={t("next_changes_failed")}
            action={
              <Button onClick={() => void result.refetch()}>
                {t("retry")}
              </Button>
            }
          />
        )}
        {stats.isError && !trashMode && (
          <Alert
            type="warning"
            title={t("next_stats_failed")}
            action={
              <Button onClick={() => void stats.refetch()}>{t("retry")}</Button>
            }
          />
        )}
        {result.isError ? (
          <RetryAlert
            showIcon
            title={t("list_failed")}
            description={result.error.message}
            retryLabel={t("retry")}
            onRetry={() => void result.refetch()}
          />
        ) : (
          <WordListTable<NextWorkspaceEntry>
            tableId={trashMode ? "lexicon-next-trash" : "lexicon-next"}
            ariaLabel={
              trashMode ? t("status_archived") : shell("nav_lexicon_next")
            }
            columns={columns}
            rows={rows}
            rowLabel={actionLabel}
            loading={result.isPending || pastEnd}
            filtered={!trashMode && filteredStats}
            toolbar={
              batchAction === "restore" && selectedRows.length > 0 ? (
                <Space wrap>
                  <Button
                    icon={<Undo2Icon />}
                    disabled={!mayCommand("restore", selectedRows)}
                    onClick={() => begin("restore", selectedRows, "batch")}
                  >
                    {t("restore")}({selectedRows.length})
                  </Button>
                  <Button
                    danger
                    disabled={!mayCommand("delete", selectedRows)}
                    onClick={() => begin("delete", selectedRows)}
                  >
                    {t("delete")}({selectedRows.length})
                  </Button>
                </Space>
              ) : (
                limitWarning && (
                  <span role="alert" className="lexicon-batch-notice">
                    {limitWarning}
                  </span>
                )
              )
            }
            toolbarExtra={trashLink}
            selection={{
              keys: Object.keys(selected),
              toolbar: batchSelecting && (
                <EntrySelectionBar
                  rows={selectedRows}
                  label={workspaceEntryLabel}
                  posDisplayName={posDisplayName}
                  currentIds={
                    result.isPending
                      ? undefined
                      : new Set(rows.map((row) => row.id))
                  }
                  blockedIds={
                    new Set(
                      selectedRows
                        .filter((row) => !mayCommand("archive", [row]))
                        .map((row) => row.id)
                    )
                  }
                  remove={removeSelection}
                  clear={exitSelection}
                  archive={() => begin("archive", selectedRows, "batch")}
                  limitWarning={limitWarning}
                />
              ),
              disabled: (row) =>
                !allowed(
                  row,
                  row.status === "archived" ? "restore" : "archive"
                ) &&
                actor?.role !== "super_admin" &&
                !hasAdminPermission(actor, "words.publish"),
              onChange: (keys, records) => {
                if (
                  batchAction === "archive" &&
                  keys.length > ENTRY_BATCH_LIMIT
                ) {
                  setLimitReached(true);
                  return;
                }
                setLimitReached(false);
                const current = new Map(records.map((row) => [row.id, row]));
                setSelected((previous) =>
                  Object.fromEntries(
                    keys
                      .map((key) => [key, current.get(key) ?? previous[key]!])
                      .filter(([, row]) => row)
                  )
                );
              }
            }}
            emptyText={
              <TableEmptyState
                message={trashMode ? t("trash_empty") : t("empty")}
                filteredMessage={
                  trashMode ? undefined : t("next_no_matching_entries")
                }
                filtered={filtered}
                onResetFilters={reset}
              />
            }
            page={page}
            pageSize={pageSize}
            total={result.data?.pagination.total ?? 0}
            onPageChange={(next, size) =>
              setSearch(
                withLanguages(
                  serializeWordListSearchParams(
                    filters,
                    size === pageSize ? next : 1,
                    size
                  )
                )
              )
            }
          />
        )}
      </ResultsPanel>
      {confirmation && (
        <Modal
          open
          className={reviewArchive ? "lexicon-archive-modal" : undefined}
          classNames={
            reviewArchive ? { mask: "lexicon-archive-mask" } : undefined
          }
          width={reviewArchive ? "min(640px, calc(100vw - 32px))" : undefined}
          title={
            reviewArchive && confirmation.rows.length === 1
              ? t("next_archive_entry_title")
              : t(`${confirmation.request.action}_selected_title`, {
                  count: confirmation.rows.length
                })
          }
          {...pendingModalProps(pending)}
          okText={t(
            confirmation.request.action === "restore"
              ? "restore"
              : confirmation.request.action === "archive"
                ? "archive"
                : "delete"
          )}
          cancelText={t("cancel")}

          okButtonProps={{
            danger: confirmation.request.action !== "restore",
            disabled:
              conflict ||
              !mayCommand(confirmation.request.action, confirmation.rows)
          }}
          onCancel={() => {
            if (lock.current) return;
            setConfirmation(undefined);
            const { opener } = confirmation;
            if (opener) {
              // 等待弹窗解除焦点限制，禁止返回「更多」时再次展开菜单。
              requestAnimationFrame(() => {
                if (
                  !opener.isConnected ||
                  document.activeElement !== document.body
                )
                  return;
                opener.focus({ preventScroll: true });
                setOpenActionRow(undefined);
              });
            }
          }}
          onOk={() => void submit()}
        >
          {reviewArchive ? (
            <EntrySelectionTable
              rows={confirmation.rows}
              label={workspaceEntryLabel}
              posDisplayName={posDisplayName}
            />
          ) : (
            <p className="tsz-words">
              {confirmation.rows.map(workspaceEntryLabel).join("、")}
            </p>
          )}
          {confirmation.request.action === "delete" && (
            <>
              <p>{t("delete_help")}</p>
              <p>{t("next_delete_history_help")}</p>
            </>
          )}
          {confirmation.request.action === "restore" && (
            <p>{t("next_restore_help")}</p>
          )}
          {error && <Alert type="error" title={error} />}
          {conflict && (
            <Button
              onClick={() => {
                setConfirmation(undefined);
                clearSelection();
                void refresh();
              }}
            >
              {t("refresh_confirm")}
            </Button>
          )}
        </Modal>
      )}
      {annotationEntry && (
        <EntryAnnotationModal
          key={`${annotationEntry.id}:${annotationVersion}`}
          rows={
            annotationConflict
              ? annotationConflict.entries.map((item) => ({
                  key: item.entry_id,
                  label: item.presentation.label,
                  annotation: item.annotation,
                  posLabels: item.pos_labels,
                  glossPreviews: item.gloss_previews,
                  createdByName: item.created_by_name,
                  updatedAt: item.updated_at,
                  referenceCount: item.inbound_relations.total,
                  href: `/lexicon-next/${item.entry_id}?${languageSearch}`,
                  readOnly: item.entry_id !== annotationEntry.id,
                  readOnlyHint:
                    item.entry_id === annotationEntry.id
                      ? undefined
                      : editorT("creation_for_comparison_only")
                }))
              : [
                  {
                    key: annotationEntry.id,
                    label: workspaceEntryLabel(annotationEntry),
                    annotation: annotationEntry.annotation,
                    posLabels: annotationEntry.part_of_speech,
                    glossPreviews: annotationEntry.gloss
                      ? [annotationEntry.gloss]
                      : [],
                    readOnly: !allowed(annotationEntry, "edit")
                  }
                ]
          }
          groups={annotationConflict?.groups ?? []}
          busy={pending}
          saveDisabled={conflict}
          error={error}
          onClose={() => {
            if (!lock.current) {
              setAnnotationEntry(undefined);
              setAnnotationConflict(undefined);
            }
          }}
          onSave={async (values) => {
            if (lock.current || conflict || !allowed(annotationEntry, "edit"))
              return;
            lock.current = true;
            setPending(true);
            setError(undefined);
            try {
              const saved = await requests.annotation(annotationEntry.id, {
                annotation: values[annotationEntry.id] || null,
                base_annotation_revision:
                  annotationConflict?.entries.find(
                    (item) => item.entry_id === annotationEntry.id
                  )?.annotation_revision ?? annotationEntry.annotation_revision
              });
              // 只同步标注，批量命令仍使用勾选时的词条版本和生命周期版本。
              setSelected((previous) => {
                const row = previous[saved.entry_id];
                if (!row) return previous;
                return {
                  ...previous,
                  [saved.entry_id]: {
                    ...row,
                    annotation: saved.annotation,
                    annotation_revision: saved.annotation_revision
                  }
                };
              });
              setAnnotationEntry(undefined);
              setAnnotationConflict(undefined);
              await refresh();
            } catch (failure) {
              if (
                failure instanceof HttpError &&
                failure.status === 409 &&
                failure.code === "annotation_conflict" &&
                failure.meta?.annotation_conflict
              ) {
                setAnnotationConflict(failure.meta.annotation_conflict);
                setAnnotationVersion((version) => version + 1);
                setError(
                  editorT(
                    "creation_annotations_or_base_form_groups_have_changed_confirm_again_using_the_current_annotations"
                  )
                );
              } else if (
                failure instanceof HttpError &&
                failure.status === 403
              ) {
                setError(annotationForbiddenMessage(failure.code, editorT));
              } else {
                setError(
                  failure instanceof Error ? failure.message : t("list_failed")
                );
                setConflict(
                  failure instanceof HttpError && failure.status === 409
                );
              }
            } finally {
              lock.current = false;
              setPending(false);
            }
          }}
        />
      )}
    </div>
  );
}
