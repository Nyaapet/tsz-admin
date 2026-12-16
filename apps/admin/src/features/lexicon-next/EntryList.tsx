import { PartOfSpeechAbbreviation } from "@/features/dictionary/part-of-speech/PartOfSpeechAbbreviation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ChevronDownIcon,
  createLucideIcon,
  PlusIcon,
  Trash2Icon,
  Undo2Icon
} from "lucide-react";
import dayjs from "dayjs";
import { HttpError } from "@tsz/api-client";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import {
  Alert,
  Button,
  PageHeader,
  Space,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Form } from "@tsz/ui/admin/forms";
import { App, Dropdown, Modal, Popover, Tooltip } from "@tsz/ui/admin/overlays";
import type {
  CefrLevel,
  EntryAnnotationConflict,
  NextListCommand,
  NextWorkspaceEntry,
  NextWorkspaceQuery
} from "@tsz/types";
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
import "@/features/dictionary/smart-dictionary.css";
import "@/features/dictionary/word-list-controls.css";

function cefrLevelColor(level: string) {
  return CEFR_LEVELS.includes(level as CefrLevel)
    ? cefrColor(level as CefrLevel)
    : undefined;
}

const WastebasketIcon = createLucideIcon("Wastebasket", [
  ["ellipse", { cx: 12, cy: 5, rx: 8, ry: 3, key: "rim" }],
  ["path", { d: "m4 5 2 15c0 1 3 2 6 2s6-1 6-2l2-15", key: "basket" }],
  ["path", { d: "m8 8 1 12m3-12v13m4-13-1 12", key: "ribs" }],
  ["path", { d: "M5 11c4 2 10 2 14 0M6 16c3 2 9 2 12 0", key: "mesh" }]
]);

export function EntryList({
  requests,
  trashMode = false,
  partOfSpeechCodes
}: {
  requests: LexiconNextRequests;
  trashMode?: boolean;
  partOfSpeechCodes: string[];
}) {
  const { t, i18n } = useLexiconListTranslation();
  function fallbackEntryName(row: NextWorkspaceEntry) {
    return row.name_variants === undefined ? row.headword : t("unnamed_entry");
  }
  function workspaceEntryLabel(row: NextWorkspaceEntry) {
    return entryNameLabel(row.name_variants, fallbackEntryName(row));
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
    setReferenceEntry({ id: row.id, label: workspaceEntryLabel(row) });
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
  const [confirmation, setConfirmation] = useState<{
    request: NextListCommand;
    rows: NextWorkspaceEntry[];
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
  useEffect(() => {
    setSelected({});
    setOpenActionRow(undefined);
  }, [trashMode, actor?.id, actor?.permission_version, target, medium]);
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
    setSelected({});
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
    rows: NextWorkspaceEntry[]
  ) {
    if (lock.current || !rows.length || rows.length > 50) return;
    setError(undefined);
    setConflict(false);
    setConfirmation({
      rows,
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
    rows.length <= 50 &&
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
    setPending(true);
    setError(undefined);
    try {
      const result = await requests.command(confirmation.request);
      const { action } = confirmation.request;
      setSelected({});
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
  const columns: WordColumn<NextWorkspaceEntry>[] = [
    {
      key: "status",
      title: t("column_entry_status"),
      width: 84,
      fixed: "left",
      wideOnly: true,
      defaultVisible: !trashMode,
      render: (row) => (
        <Tag color={row.status === "published" ? "success" : "default"}>
          {t(`status_${row.status}`)}
        </Tag>
      )
    },
    {
      key: "label",
      title: t("entry_name"),
      width: 180,
      fixed: "left",
      ellipsis: true,
      render: (row) => (
        <WordListNames
          fallbackName={fallbackEntryName(row)}
          variants={row.name_variants}
          annotation={row.annotation_visible ? row.annotation : null}
          kindLabel={kindLabel(row.kind)}
        />
      )
    },
    {
      key: "kind",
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
                {row.gloss}
              </section>
            }
          >
            <Button
              type="text"
              size="small"
              className="lexicon-next-gloss-trigger"
              aria-label={t("next_gloss_expand", {
                label: workspaceEntryLabel(row)
              })}
            >
              <span>{row.gloss}</span>
            </Button>
          </Popover>
        ) : (
          <span className="word-list-empty-value">—</span>
        )
    },
    {
      key: "pos_list",
      title: t("pos"),
      width: 100,
      wideOnly: true,
      render: (row) => (
        <Space size={[4, 4]} wrap>
          {row.part_of_speech.map((code) => (
            <Tooltip
              key={code}
              title={lookup.byCode.has(code) ? posDisplayName(code) : undefined}
            >
              <Tag style={{ margin: 0 }}>
                <PartOfSpeechAbbreviation lookup={lookup} code={code} />
              </Tag>
            </Tooltip>
          ))}
        </Space>
      )
    },
    {
      key: "levels",
      title: t("column_meaning_level"),
      width: 80,
      wideOnly: true,
      render: (row) =>
        row.levels?.length ? (
          <Space size={4} wrap>
            {row.levels.map((level) => (
              <Tag key={level} color={cefrLevelColor(level)}>
                {level}
              </Tag>
            ))}
          </Space>
        ) : (
          <span>-</span>
        )
    },
    {
      key: "updated_at",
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
            label: workspaceEntryLabel(row)
          })}
          onClick={() => openReferences(row)}
        >
          {t("next_check_references")}
        </Button>
      )
    },
    {
      key: "action",
      title: t("actions"),
      width: 190,
      fixed: "right",
      render: (row) => (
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
              onClick={() =>
                navigate(`/lexicon-next/${row.id}?${languageSearch}`)
              }
            >
              {t(
                row.status === "archived" || !allowed(row, "edit")
                  ? "action_view"
                  : row.status === "published"
                    ? "action_edit"
                    : "action_create"
              )}
            </Button>
          </div>
          <Dropdown
            trigger={["hover", "click"]}
            placement="bottomRight"
            open={openActionRow === row.id}
            onOpenChange={(open) =>
              setOpenActionRow((current) =>
                open ? row.id : current === row.id ? undefined : current
              )
            }
            classNames={{ root: "word-list-action-menu" }}
            menu={{
              onClick: () => setOpenActionRow(undefined),
              items: [
                ...(row.annotation_visible &&
                row.status !== "archived" &&
                allowed(row, "edit")
                  ? [
                      {
                        key: "annotation",
                        label: t("annotation"),
                        onClick: () => void openAnnotation(row.id)
                      }
                    ]
                  : []),
                ...(row.status !== "archived"
                  ? [
                      {
                        key: "lifecycle",
                        label: t("archive"),
                        danger: true,
                        icon: <Trash2Icon />,
                        disabled: !mayCommand("archive", [row]) || pending,
                        onClick: () => begin("archive", [row])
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
                  onClick: () => openReferences(row)
                }
              ]
            }}
          >
            <Button
              type="text"
              size="small"
              className="word-list-more-action"
              aria-label={t("next_more_actions", {
                label: workspaceEntryLabel(row)
              })}
              aria-haspopup="menu"
              aria-expanded={openActionRow === row.id}
              onFocus={(event) => {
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
  const batchAction =
    trashMode || filters.status === "archived" ? "restore" : "archive";
  const filtered = Object.entries(filters).some(
    ([key, value]) => value && !(trashMode && key === "status")
  );
  const errorActions = result.isError ? (
    <div className="word-list-page-actions">
      <Link
        to={`${trashMode ? "/lexicon-next" : "/lexicon-next/trash"}${languageSearch ? `?${languageSearch}` : ""}`}
      >
        {trashMode ? <Undo2Icon /> : <WastebasketIcon />}
        {trashMode ? shell("nav_lexicon_next") : t("view_trash")}
      </Link>
      {!trashMode && canCreate && (
        <Button
          type="primary"
          icon={<PlusIcon />}
          onClick={() => navigate(`/lexicon-next/new?${languageSearch}`)}
        >
          {t("create")}
        </Button>
      )}
    </div>
  ) : undefined;
  return (
    <div
      className={`word-list-page ${trashMode ? "word-list-page--trash" : "word-list-page--library"}`}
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
          <Space wrap>
            {!trashMode && hasAdminPermission(actor, "words.edit") && (
              <Link className="ui-btn" to="/lexicon-next/studio">
                {shell("nav_lexicon_studio")}
              </Link>
            )}
            {errorActions}
          </Space>
        }
      >
        {!trashMode && (
          <Space size={16} wrap className="word-list-stats">
            {(["total", "today", "month"] as const).map((key) => (
              <Typography.Text key={key} type="secondary">
                {t(
                  key === "total" && filteredStats
                    ? "next_filtered_total_stat"
                    : `${key}_stat`
                )}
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
        showLevel={false}
        kindLabel={kindLabel}
        posDisplayName={posDisplayName}
      />
      <section
        className="word-list-panel word-list-results-panel"
        aria-label={t("entry_list")}
      >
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
          <Alert
            type="error"
            showIcon
            title={t("list_failed")}
            description={result.error.message}
            action={
              <Button onClick={() => void result.refetch()}>
                {t("retry")}
              </Button>
            }
          />
        ) : (
          <WordListTable<NextWorkspaceEntry>
            tableId={trashMode ? "lexicon-next-trash" : "lexicon-next"}
            ariaLabel={
              trashMode ? t("status_archived") : shell("nav_lexicon_next")
            }
            columns={columns}
            rows={rows}
            rowLabel={workspaceEntryLabel}
            loading={result.isPending}
            toolbar={
              <div className="word-list-table-actions">
                {!trashMode && canCreate && (
                  <Button
                    type="primary"
                    icon={<PlusIcon />}
                    onClick={() =>
                      navigate(`/lexicon-next/new?${languageSearch}`)
                    }
                  >
                    {t("create")}
                  </Button>
                )}
                <div hidden={!selectedRows.length}>
                  <Space wrap>
                    {!trashMode &&
                      hasAdminPermission(actor, "words.publish") && (
                        <Tooltip
                          title={t("next_publish_unavailable")}
                          trigger={["hover", "focus"]}
                        >
                          <span>
                            <Button disabled>{t("batch_publish")}</Button>
                          </span>
                        </Tooltip>
                      )}
                    <Button
                      danger={batchAction === "archive"}
                      icon={
                        batchAction === "restore" ? (
                          <Undo2Icon />
                        ) : (
                          <Trash2Icon />
                        )
                      }
                      disabled={!mayCommand(batchAction, selectedRows)}
                      onClick={() => begin(batchAction, selectedRows)}
                    >
                      {t(
                        batchAction === "restore" ? "restore_spaced" : "archive"
                      )}
                      ({selectedRows.length})
                    </Button>
                    {batchAction === "restore" && (
                      <Button
                        danger
                        disabled={!mayCommand("delete", selectedRows)}
                        onClick={() => begin("delete", selectedRows)}
                      >
                        {t("delete")}({selectedRows.length})
                      </Button>
                    )}
                  </Space>
                </div>
              </div>
            }
            toolbarExtra={
              <Link
                className="word-list-table-extra-action"
                to={`${trashMode ? "/lexicon-next" : "/lexicon-next/trash"}${languageSearch ? `?${languageSearch}` : ""}`}
              >
                {trashMode ? <Undo2Icon /> : <WastebasketIcon />}
                {trashMode ? shell("nav_lexicon_next") : t("view_trash")}
              </Link>
            }
            selection={{
              keys: Object.keys(selected),
              disabled: (row) =>
                !allowed(
                  row,
                  row.status === "archived" ? "restore" : "archive"
                ) &&
                actor?.role !== "super_admin" &&
                !hasAdminPermission(actor, "words.publish"),
              onChange: (keys, records) =>
                setSelected((previous) =>
                  Object.fromEntries(
                    keys
                      .map((key) => [
                        key,
                        records.find((row) => row.id === key) ?? previous[key]!
                      ])
                      .filter(([, row]) => row)
                  )
                )
            }}
            emptyText={
              <TableEmptyState
                message={trashMode ? t("trash_empty") : t("empty")}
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
      </section>
      {confirmation && (
        <Modal
          open
          title={t(`${confirmation.request.action}_selected_title`, {
            count: confirmation.rows.length
          })}
          confirmLoading={pending}
          okText={t(
            confirmation.request.action === "restore"
              ? "restore"
              : confirmation.request.action === "archive"
                ? "archive"
                : "delete"
          )}
          cancelText={t("cancel")}
          closable={!pending}
          maskClosable={!pending}
          keyboard={!pending}
          cancelButtonProps={{ disabled: pending }}
          okButtonProps={{
            danger: confirmation.request.action !== "restore",
            disabled:
              conflict ||
              !mayCommand(confirmation.request.action, confirmation.rows)
          }}
          onCancel={() => {
            if (!lock.current) setConfirmation(undefined);
          }}
          onOk={() => void submit()}
        >
          <p className="tsz-words">
            {confirmation.rows.map(workspaceEntryLabel).join("、")}
          </p>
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
                setSelected({});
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
              await requests.annotation(annotationEntry.id, {
                annotation: values[annotationEntry.id] || null,
                base_annotation_revision:
                  annotationConflict?.entries.find(
                    (item) => item.entry_id === annotationEntry.id
                  )?.annotation_revision ?? annotationEntry.annotation_revision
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
