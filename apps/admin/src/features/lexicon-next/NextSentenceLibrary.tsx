import { useEffect, useId, useState } from "react";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  Flex,
  PageHeader,
  Skeleton,
  Space,
  Typography
} from "@tsz/ui/admin/display";
import { Form, Input, Select } from "@tsz/ui/admin/forms";
import { Drawer } from "@tsz/ui/admin/overlays";
import type { TableColumnsType } from "@tsz/ui/admin/table";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import type {
  AdminProfile,
  NextSentence,
  NextSentenceListItem
} from "@tsz/types";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import dayjs from "dayjs";
import { PlusIcon, RotateCwIcon, SearchIcon } from "lucide-react";
import { entryNameLabel } from "@/features/dictionary/presentation";
import { AdminRequestError } from "@/components/AdminRequestError";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import {
  api,
  searchSentencesByReferencingEntry,
  useAuthStore
} from "@/lib/auth";
import { useSentenceTranslation } from "@/features/sentences/i18n";
import { NextSentenceEditor } from "./NextSentenceEditor";
import "./sentences.css";
import { sentenceLevels } from "./sentenceModel";
import {
  SentenceReferencingEntries,
  useSentenceReferencingEntries
} from "./SentenceReferencingEntries";

const dialects = ["en-US", "en-GB"] as const;
type Dialect = (typeof dialects)[number];
type EntryOption = { value: string; label: string };
type Filters = {
  keyword: string;
  target: Dialect | "all";
  medium: "zh-Hans" | "zh-Hant";
  level?: string;
};
const initialFilters: Filters = {
  keyword: "",
  target: "all",
  medium: "zh-Hans"
};

export function NextSentenceLibrary() {
  const profile = useAuthStore((state) => state.profile);
  return <SentenceLibraryWorkspace key={profile?.id} profile={profile} />;
}

function SentenceLibraryWorkspace({
  profile
}: {
  profile: AdminProfile | null;
}) {
  const { t } = useSentenceTranslation();
  const requests = api.lexiconNext;
  const client = useQueryClient();
  const canCreate = hasAdminPermission(profile, "sentences.create");
  const canOpenEditor =
    canCreate || hasAdminPermission(profile, "sentences.edit");
  const [input, setInput] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const entryPickerId = useId();
  const focusEntryPicker = () =>
    document.getElementById(entryPickerId)?.focus();
  const [selectedEntry, setSelectedEntry] = useState<EntryOption>();
  const [appliedEntryId, setAppliedEntryId] = useState<string>();
  const [entrySearch, setEntrySearch] = useState("");
  const [searchArchivedEntries, setSearchArchivedEntries] = useState(false);
  const [debouncedEntrySearch, setDebouncedEntrySearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [opened, setOpened] = useState<{
    id: string;
    target: string;
    medium: Filters["medium"];
  }>();
  const [editing, setEditing] = useState<{
    target: Dialect;
    medium: Filters["medium"];
    id?: string;
  }>();
  const [editorSession, setEditorSession] = useState<{
    source: NextSentence | null;
    associationsAvailable: boolean;
  }>();
  const canBrowseEntries = hasAdminPermission(profile, "words.access");
  const referencingEntryId = canBrowseEntries ? appliedEntryId : undefined;
  const headword = entrySearch.trim();
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedEntrySearch(headword), 250);
    return () => clearTimeout(timer);
  }, [headword]);
  const showEntryCandidates = canBrowseEntries && headword !== "";
  const searchEntries =
    showEntryCandidates && headword === debouncedEntrySearch;
  const entryCandidates = useInfiniteQuery({
    queryKey: [
      "admin-lexicon-next",
      "sentence-entry-candidates",
      profile?.id,
      headword,
      searchArchivedEntries
    ],
    queryFn: ({ pageParam }) =>
      requests.workspaceList({
        target_language: "en",
        headword,
        status: searchArchivedEntries ? "archived" : undefined,
        page: pageParam,
        page_size: 20
      }),
    initialPageParam: 1,
    getNextPageParam: ({ pagination }) =>
      pagination.page < pagination.total_pages
        ? pagination.page + 1
        : undefined,
    enabled: searchEntries,
    retry: false
  });
  const candidates = new Map(
    searchEntries
      ? entryCandidates.data?.pages.flatMap(({ items }) =>
          items.map((entry) => [entry.id, entry] as const)
        )
      : []
  );
  const candidateOptions = Array.from(candidates.values(), (entry) => ({
    value: entry.id,
    label: [
      entryNameLabel(entry.name_variants, entry.headword),
      entry.annotation_visible ? entry.annotation : null,
      entry.gloss,
      entry.status === "archived" ? t("next_entry_archived") : null
    ]
      .filter(Boolean)
      .join(" · ")
  }));
  const candidateLabelCounts = new Map<string, number>();
  for (const { label } of candidateOptions) {
    candidateLabelCounts.set(label, (candidateLabelCounts.get(label) ?? 0) + 1);
  }
  const entryOptions = candidateOptions.map((option) =>
    candidateLabelCounts.get(option.label) !== 1
      ? { ...option, label: `${option.label} · ${option.value.slice(-8)}` }
      : option
  );
  const listKey = ["admin-lexicon-next", "sentence-list", profile?.id];
  const detailKey = ["admin-lexicon-next", "sentence", profile?.id];
  const list = useQuery({
    queryKey: [
      ...listKey,
      "library",
      { ...filters, referencingEntryId },
      page,
      pageSize
    ],
    queryFn: () => {
      const query = {
        target_language: "en",
        target_locale: filters.target,
        medium_locale: filters.medium,
        keyword: filters.keyword || undefined,
        level: filters.level,
        page,
        page_size: pageSize
      };
      return referencingEntryId
        ? searchSentencesByReferencingEntry(referencingEntryId, query)
        : requests.sentences(query);
    },
    placeholderData: keepPreviousData
  });
  const detailId = editing?.id ?? opened?.id;
  const detail = useQuery({
    queryKey: [...detailKey, detailId],
    queryFn: () => requests.sentence(detailId!),
    enabled: detailId !== undefined
  });
  const pageReferenceIds = canBrowseEntries
    ? (list.data?.items ?? [])
        .filter((row) => row.reference_count > 0)
        .map((row) => row.id)
    : [];
  const pageReferences = useSentenceReferencingEntries(
    profile?.id,
    pageReferenceIds
  );
  const detailIsOnPage = opened && pageReferenceIds.includes(opened.id);
  const detailReferences = useSentenceReferencingEntries(
    profile?.id,
    canBrowseEntries &&
      opened &&
      !detailIsOnPage &&
      (detail.data?.reference_count ?? 0) > 0
      ? [opened.id]
      : []
  );
  const capability = useQuery({
    queryKey: ["admin-lexicon-next", "capabilities", profile?.id],
    queryFn: () => requests.capabilities(),
    enabled:
      canOpenEditor && editing !== undefined && editorSession === undefined,
    retry: false
  });
  const canEdit = (owner: string) =>
    canAdminResourceAction(profile, "sentences", "edit", owner);
  const setSearch = (next: Filters, entryId?: string) => {
    setFilters({ ...next, keyword: next.keyword.trim() });
    setAppliedEntryId(entryId);
    setEntrySearch("");
    setSearchArchivedEntries(false);
    setPage(1);
  };
  const reset = () => {
    setInput(initialFilters);
    setSelectedEntry(undefined);
    setSearch(initialFilters);
  };
  const close = () => {
    setOpened(undefined);
    setEditing(undefined);
    setEditorSession(undefined);
  };
  const dialectLabel = (locale: string) =>
    locale === "en-US" ? t("next_us") : t("next_gb");
  const mediumLabel = (locale: string) =>
    locale === "zh-Hant" ? t("next_traditional") : t("next_simplified");
  const openRow = (row: NextSentenceListItem) => {
    setOpened({ id: row.id, target: row.locale, medium: filters.medium });
  };
  const columns: TableColumnsType<NextSentenceListItem> = [
    {
      title: t("sentence"),
      key: "content",
      width: 360,
      render: (_, row) => (
        <RichTextReadOnly
          className="lexicon-next-sentence-text"
          value={row.content}
        />
      )
    },
    {
      title: t("next_dialect"),
      dataIndex: "locale",
      width: 120,
      render: dialectLabel
    },
    { title: t("level_short"), dataIndex: "level", width: 80 },
    {
      title: t("next_translation_count"),
      dataIndex: "translation_count",
      width: 90
    },
    {
      title: t("next_reference_count"),
      dataIndex: "reference_count",
      width: 100
    },
    ...(canBrowseEntries
      ? [
          {
            title: t("next_referencing_entries"),
            key: "referencing_entries",
            width: 180,
            render: (_: unknown, row: NextSentenceListItem) => (
              <SentenceReferencingEntries
                sentenceId={row.id}
                referenceCount={row.reference_count}
                target={row.locale}
                query={pageReferences}
                onMore={() => openRow(row)}
              />
            )
          }
        ]
      : []),
    {
      title: t("updated_at"),
      dataIndex: "updated_at",
      width: 165,
      render: (value: string) => dayjs(value).format("YYYY-MM-DD HH:mm")
    },
    {
      title: t("actions"),
      key: "actions",
      width: 132,
      fixed: canBrowseEntries ? "right" : undefined,
      render: (_, row) => (
        <Space size="small">
          <Button type="link" size="small" onClick={() => openRow(row)}>
            {t("view")}
          </Button>
          {canEdit(row.owner_id) &&
            dialects.some((locale) => locale === row.locale) && (
              <Button
                type="link"
                size="small"
                onClick={() =>
                  setEditing({
                    id: row.id,
                    target: row.locale as Dialect,
                    medium: filters.medium
                  })
                }
              >
                {t("edit")}
              </Button>
            )}
        </Space>
      )
    }
  ];
  const total = list.data?.pagination.total;
  const current = detail.data;
  const canUseEditor =
    editing &&
    (!editing.id ||
      capability.data?.pre_a1_editing === true ||
      !current?.draft.variants.some((v) => v.level === "Pre-A1")) &&
    (editing.id ? current && canEdit(current.owner_id) : canCreate);
  useEffect(() => {
    if (
      editorSession ||
      !editing ||
      !canUseEditor ||
      !capability.data?.sentence_details
    )
      return;
    setEditorSession({
      source: editing.id ? (current ?? null) : null,
      associationsAvailable: capability.data.sentence_associations === true
    });
  }, [editorSession, editing, canUseEditor, capability.data, current]);
  const drawerOpen = Boolean((opened || editing) && !editorSession);
  return (
    <Flex vertical gap="middle">
      <PageHeader
        title={t("title")}
        breadcrumb={
          <Breadcrumb
            aria-label={t("breadcrumb_label")}
            items={[{ title: t("breadcrumb") }]}
          />
        }
        actions={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusIcon />}
              onClick={() =>
                setEditing({
                  target: filters.target === "all" ? "en-US" : filters.target,
                  medium: filters.medium
                })
              }
            >
              {t("create")}
            </Button>
          )
        }
      />
      <Card className="admin-filter-card" size="small">
        <Form
          className="admin-filter-form"
          layout="inline"
          colon={false}
          onFinish={() =>
            setSearch(
              input,
              canBrowseEntries ? selectedEntry?.value : undefined
            )
          }
        >
          <Form.Item label={t("keyword")}>
            <Input
              aria-label={t("keyword_label")}
              placeholder={t("next_keyword_placeholder")}
              value={input.keyword}
              maxLength={200}
              onChange={(event) =>
                setInput({ ...input, keyword: event.target.value })
              }
            />
          </Form.Item>
          {canBrowseEntries && (
            <Form.Item label={t("next_referencing_entries")}>
              <Flex
                vertical
                onKeyDownCapture={(event) => {
                  // The popup actions participate in the normal tab order.
                  if (event.key === "Tab" && showEntryCandidates)
                    event.stopPropagation();
                }}
              >
                <Select<EntryOption | undefined>
                  id={entryPickerId}
                  aria-label={t("next_referencing_entries")}
                  showAction={["focus"]}
                  placeholder={t("next_referencing_entry_placeholder")}
                  labelInValue
                  allowClear
                  virtual={false}
                  value={selectedEntry}
                  options={entryOptions}
                  showSearch={{
                    searchValue: entrySearch,
                    onSearch: (value) => {
                      setEntrySearch(value.slice(0, 200));
                      if (!value.trim()) setSearchArchivedEntries(false);
                    },
                    filterOption: false
                  }}
                  loading={
                    showEntryCandidates &&
                    (!searchEntries || entryCandidates.isFetching)
                  }
                  notFoundContent={
                    !showEntryCandidates
                      ? null
                      : searchEntries && entryCandidates.isError
                        ? t("next_references_failed")
                        : undefined
                  }
                  getPopupContainer={(anchor) =>
                    anchor.parentElement ?? document.body
                  }
                  popupRender={(menu) => (
                    <>
                      {menu}
                      {showEntryCandidates && (
                        <Flex
                          gap="small"
                          wrap
                          onMouseDown={(event) => event.preventDefault()}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ")
                              event.stopPropagation();
                          }}
                        >
                          <Button
                            type="link"
                            size="small"
                            onClick={() => {
                              setSearchArchivedEntries(!searchArchivedEntries);
                              focusEntryPicker();
                            }}
                          >
                            {t(
                              searchArchivedEntries
                                ? "next_search_active_entries"
                                : "next_search_archived_entries"
                            )}
                          </Button>
                          {searchEntries && entryCandidates.hasNextPage && (
                            <Button
                              type="link"
                              size="small"
                              loading={entryCandidates.isFetchingNextPage}
                              onClick={() => {
                                focusEntryPicker();
                                void entryCandidates.fetchNextPage({
                                  cancelRefetch: false
                                });
                              }}
                            >
                              {t(
                                entryCandidates.isFetchNextPageError
                                  ? "next_retry_more_entries"
                                  : "next_load_more_entries"
                              )}
                            </Button>
                          )}
                        </Flex>
                      )}
                    </>
                  )}
                  onChange={(entry) => {
                    setSelectedEntry(entry);
                    setEntrySearch("");
                    setSearchArchivedEntries(false);
                  }}
                />
              </Flex>
            </Form.Item>
          )}
          <Form.Item label={t("next_dialect")}>
            <Select
              aria-label={t("next_dialect")}
              value={input.target}
              options={[
                { value: "all", label: t("next_all_dialects") },
                ...dialects.map((value) => ({
                  value,
                  label: dialectLabel(value)
                }))
              ]}
              onChange={(target) => setInput({ ...input, target })}
            />
          </Form.Item>
          <Form.Item label={t("next_medium")}>
            <Select
              aria-label={t("next_medium")}
              value={input.medium}
              options={(["zh-Hans", "zh-Hant"] as const).map((value) => ({
                value,
                label: mediumLabel(value)
              }))}
              onChange={(medium) => setInput({ ...input, medium })}
            />
          </Form.Item>
          <Form.Item label={t("level")}>
            <Select
              aria-label={t("level_filter")}
              value={input.level}
              placeholder={t("next_all_levels")}
              allowClear
              options={sentenceLevels.map((value) => ({ value, label: value }))}
              onChange={(level) => setInput({ ...input, level })}
            />
          </Form.Item>
          <Space>
            <Button
              htmlType="submit"
              icon={<SearchIcon />}
              loading={list.isFetching}
            >
              {t("search")}
            </Button>
            <Button icon={<RotateCwIcon />} onClick={reset}>
              {t("reset")}
            </Button>
          </Space>
        </Form>
      </Card>
      <Card size="small">
        {list.isError ? (
          <Alert
            type="error"
            title={t("load_failed")}
            description={<AdminRequestError error={list.error} />}
            action={
              <Button onClick={() => void list.refetch()}>{t("retry")}</Button>
            }
          />
        ) : list.isPending ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : (
          <AdminTable
            tableId="next-sentence-library"
            rowKey="id"
            columns={columns}
            dataSource={list.data.items}
            scroll={{ x: canBrowseEntries ? 1227 : 1047 }}
            toolbar={
              <strong aria-live="polite">
                {t("total_count", { count: total })}
              </strong>
            }
            locale={{
              emptyText: (
                <TableEmptyState
                  message={t("empty")}
                  filtered={Boolean(
                    filters.keyword ||
                    referencingEntryId ||
                    filters.level ||
                    filters.target !== "all"
                  )}
                  onResetFilters={reset}
                />
              )
            }}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              showTotal: (count) => t("total_count", { count }),
              onChange: (nextPage, nextSize) => {
                setPage(nextSize === pageSize ? nextPage : 1);
                setPageSize(nextSize);
              }
            }}
          />
        )}
      </Card>
      <Drawer
        open={drawerOpen}
        title={editing && !editing.id ? t("create") : t("details")}
        size={640}
        onClose={close}
      >
        {detailId && detail.isError ? (
          <Alert
            type="error"
            title={t("load_failed")}
            description={<AdminRequestError error={detail.error} />}
            action={
              <Button onClick={() => void detail.refetch()}>
                {t("retry")}
              </Button>
            }
          />
        ) : editing && capability.isError ? (
          <Alert
            type="error"
            title={t("next_editor_unavailable")}
            description={<AdminRequestError error={capability.error} />}
            action={
              <Button onClick={() => void capability.refetch()}>
                {t("retry")}
              </Button>
            }
          />
        ) : (detailId && detail.isPending) ||
          (editing && capability.isPending) ? (
          <Skeleton active paragraph={{ rows: 3 }} />
        ) : editing ? (
          <Alert type="warning" title={t("next_editor_unavailable")} />
        ) : (
          current &&
          opened && (
            <Flex vertical gap="middle">
              <Typography.Text type="secondary">{current.id}</Typography.Text>
              {canBrowseEntries && (
                <Card size="small" title={t("next_referencing_entries")}>
                  <SentenceReferencingEntries
                    sentenceId={current.id}
                    referenceCount={current.reference_count}
                    target={opened.target}
                    query={detailIsOnPage ? pageReferences : detailReferences}
                  />
                </Card>
              )}
              {current.draft.variants.map((variant) => (
                <Card
                  key={variant.id}
                  size="small"
                  title={`${dialectLabel(variant.locale)} · ${variant.level}`}
                  extra={
                    canEdit(current.owner_id) &&
                    dialects.some((locale) => locale === variant.locale) && (
                      <Button
                        type="link"
                        size="small"
                        onClick={() =>
                          setEditing({
                            id: current.id,
                            target: variant.locale as Dialect,
                            medium: opened.medium
                          })
                        }
                      >
                        {t("edit")}
                      </Button>
                    )
                  }
                >
                  <Flex vertical gap="small">
                    <RichTextReadOnly
                      className="lexicon-next-sentence-text"
                      value={variant.content}
                    />
                    {variant.translations.map((translation) => (
                      <div key={translation.id}>
                        <Typography.Text type="secondary">
                          {mediumLabel(translation.locale)}
                        </Typography.Text>
                        <RichTextReadOnly value={translation.content} />
                      </div>
                    ))}
                  </Flex>
                </Card>
              ))}
            </Flex>
          )
        )}
      </Drawer>
      {editorSession && editing && (
        <NextSentenceEditor
          key={`${editing.id ?? "new"}:${editing.target}:${editing.medium}`}
          preA1Editing={capability.data?.pre_a1_editing === true}
          source={editorSession.source}
          target={editing.target}
          medium={editing.medium}
          requests={requests}
          detailsAvailable
          associationsAvailable={editorSession.associationsAvailable}
          confirmDiscardOnClose
          saveAllowed={
            editorSession.source
              ? canEdit(editorSession.source.owner_id)
              : canCreate
          }
          onClose={close}
          onSaved={(saved) => {
            client.setQueryData([...detailKey, saved.id], saved);
            void client.invalidateQueries({ queryKey: listKey });
            setPage(1);
            close();
          }}
        />
      )}
    </Flex>
  );
}
