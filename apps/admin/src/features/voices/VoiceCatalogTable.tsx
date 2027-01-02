import { useVoiceTranslation, voiceLabel, voiceSearchText } from "./i18n";
import { VoiceName } from "./VoiceDisplay";
import {
  VoiceMetadataEditor,
  type MetadataEditorState
} from "./VoiceMetadataEditor";

import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  Volume2Icon,
  PauseIcon,
  PlayIcon,
  XIcon,
  AudioLinesIcon,
  BookmarkIcon,
  EllipsisIcon,
  HeadphonesIcon,
  InfoIcon,
  PencilIcon,
  Settings2Icon
} from "lucide-react";
import type { AdminSpeechVoice, AdminVoiceLibraryItem } from "@tsz/types";
import {
  Button,
  Tag,
  PageHeader,
  Card,
  Skeleton,
  Alert
} from "@nyaapet/ui/admin/display";

import {
  Pagination,
  Table,
  type TableColumnsType
} from "@nyaapet/ui/admin/table";
import { Dropdown, Tooltip } from "@nyaapet/ui/admin/overlays";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import {
  VoiceCatalogFilters,
  filterValues,
  type Filters
} from "./VoiceCatalogFilters";
import {
  accentNames,
  accentKeys,
  ageOrder,
  interfaceNames,
  language,
  region,
  voiceAccent,
  VoiceAccentLabel,
  voiceAge,
  voiceGender,
  voiceDescription,
  voiceLocale,
  voiceModel,
  voiceRoles,
  list
} from "./VoiceCatalogInfo";
import { AdminControls } from "@nyaapet/ui/admin/context";
import { AdminTableToolbar } from "@/components/AdminTable";
import { ColumnSettings } from "@/components/ColumnSettings";
import { useColumnSettings } from "@/components/useColumnSettings";
import { GatedButton } from "@nyaapet/ui/admin/controls";
import { TableEmptyState } from "@/components/TableEmptyState";
import { personalityNames, scenarioNames, styleNames } from "./voice-labels";

const englishLanguages = new Intl.DisplayNames(["en"], { type: "language" });
function preview(text: string) {
  return (
    <Tooltip title={text}>
      <span className="voice-catalog-cell-preview">{text}</span>
    </Tooltip>
  );
}

const editFields = ["description", "accent"] as const;
type EditField = (typeof editFields)[number];
export type VoicePanel = "tune" | "notes" | "info";
const standard = {
  voice: 244,
  accent: 116,
  locale: 128,
  age: 96,
  description: 210,
  scenario: 118,
  model: 134,
  actions: 102
};
const compact = {
  voice: 207,
  accent: 102,
  locale: 98,
  age: 84,
  description: 134,
  scenario: 84,
  model: 106,
  actions: 86
};

interface Props {
  refreshButton?: ReactNode;
  notices?: ReactNode;
  loadError?: ReactNode;
  toolbar?: ReactNode;
  playback?: ReactNode;
  canEditMetadata?: boolean;
  metadataEditing?: boolean;
  metadataUnavailable?: boolean;
  onMetadataEditorChange?: (
    id: string,
    state: MetadataEditorState | null
  ) => void;
  voices: AdminSpeechVoice[];
  metadata: Map<string, AdminVoiceLibraryItem>;
  loading: boolean;
  settingsPending: boolean;
  canGenerate: boolean;
  isVoiceTextValid?: (voice: AdminSpeechVoice) => boolean;
  trialVoiceAliases?: ReadonlySet<string>;
  validText: boolean;
  activeVoice?: string;
  audioState?: "playing" | "paused";
  pendingVoice: string | null;
  onAudition: (voice: AdminSpeechVoice) => void;
  onDetails: (voice: AdminSpeechVoice, panel?: VoicePanel) => void;
}

export function VoiceCatalogTable({
  canEditMetadata = false,
  metadataEditing = false,
  metadataUnavailable = false,
  onMetadataEditorChange,
  voices,
  metadata,
  loading,
  settingsPending,
  canGenerate,
  isVoiceTextValid,
  trialVoiceAliases,
  validText,
  activeVoice,
  audioState,
  pendingVoice,
  onAudition,
  onDetails,
  refreshButton,
  notices,
  loadError,
  toolbar,
  playback
}: Props) {
  const { t, i18n } = useVoiceTranslation();
  const moreButtons = useRef(new Map<string, HTMLButtonElement>());
  const catalogRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = catalogRef.current;
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const columnWidths = width > 0 && width < 1150 ? compact : standard;
  const [query, setQuery] = useState("");
  const [commonOnly, setCommonOnly] = useState(false);
  const [sort, setSort] = useState("recommended");
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editingRows, setEditingRows] = useState<AdminSpeechVoice[] | null>(
    null
  );
  const rows = useMemo(() => {
    const search = query.trim().toLowerCase();
    return voices
      .filter((voice) => {
        const info = metadata.get(voice.alias);
        return (
          (!search ||
            [
              voice.display_name,
              ...Object.keys(interfaceNames).map((locale) =>
                language(voice, locale)
              ),
              voice.locale,
              englishLanguages.of(voice.locale.split("-")[0]!),
              new Intl.DisplayNames([voice.locale], { type: "language" }).of(
                voice.locale.split("-")[0]!
              ),
              ...Object.keys(interfaceNames).map((locale) =>
                region(voice, locale)
              ),
              voiceSearchText(accentNames[voiceAccent(voice)]),
              voice.alias,
              voice.metadata?.provider_voice_id,
              info?.description_zh,
              info?.notes,
              voice.metadata?.description,
              ...(voice.metadata?.personalities ?? []),
              ...(voice.metadata?.personalities ?? []).map((value) =>
                voiceSearchText(personalityNames[value.toLowerCase()] ?? value)
              )
            ]
              .join(" ")
              .toLowerCase()
              .includes(search)) &&
          (!commonOnly || voice.is_common) &&
          (Object.entries(filters) as [keyof Filters, string[]][]).every(
            ([key, selected]) =>
              !selected.length ||
              filterValues(voice, key).some((value) => selected.includes(value))
          )
        );
      })
      .sort((a, b) => {
        if (sort.startsWith("age")) {
          const aAge = ageOrder.indexOf(a.metadata?.age_group ?? "");
          const bAge = ageOrder.indexOf(b.metadata?.age_group ?? "");
          if (aAge === -1 || bAge === -1) {
            if (aAge !== bAge) return aAge === -1 ? 1 : -1;
          } else if (aAge !== bAge)
            return (sort === "age-desc" ? -1 : 1) * (aAge - bAge);
        }
        if (sort === "recommended" && a.is_common !== b.is_common)
          return Number(b.is_common) - Number(a.is_common);
        const order = a.display_name.localeCompare(b.display_name, "en", {
          numeric: true
        });
        return (
          (sort === "name-desc" ? -order : order) ||
          a.alias.localeCompare(b.alias)
        );
      });
  }, [voices, query, filters, metadata, sort, commonOnly]);
  // 编辑期间固定结果集与顺序，避免异步资料更新卸载未保存的行内草稿。
  if (metadataEditing && editingRows === null) setEditingRows(rows);
  if (!metadataEditing && editingRows !== null) setEditingRows(null);
  const latestVoices = new Map(voices.map((voice) => [voice.alias, voice]));
  const displayedRows =
    metadataEditing && editingRows
      ? editingRows.map((voice) => latestVoices.get(voice.alias) ?? voice)
      : rows;
  const hasFilters =
    !!query ||
    commonOnly ||
    Object.values(filters).some((value) => value.length) ||
    sort !== "recommended";
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(displayedRows.length / pageSize))
  );
  function reset() {
    setQuery("");
    setCommonOnly(false);
    setFilters({});
    setSort("recommended");
    setPage(1);
  }
  function sortOrder(key: "name" | "age") {
    return sort === `${key}-asc`
      ? ("ascending" as const)
      : sort === `${key}-desc`
        ? ("descending" as const)
        : ("none" as const);
  }
  function sortButton(key: "name" | "age") {
    const order = sortOrder(key);
    const next =
      order === "none"
        ? `${key}-asc`
        : order === "ascending"
          ? `${key}-desc`
          : "recommended";
    return (
      <Tooltip
        title={t(
          order === "descending"
            ? "common_voices_first"
            : key === "name"
              ? order === "none"
                ? "name_ascending"
                : "name_descending"
              : order === "none"
                ? "age_ascending"
                : "age_descending"
        )}
      >
        <Button
          type="text"
          size="small"
          className="voice-catalog-sort"
          aria-label={t(key === "name" ? "name_order" : "age_order")}
          aria-pressed={order !== "none"}
          disabled={metadataEditing}
          icon={
            order === "ascending" ? (
              <ArrowUpIcon />
            ) : order === "descending" ? (
              <ArrowDownIcon />
            ) : (
              <ArrowUpDownIcon />
            )
          }
          onClick={() => {
            setSort(next);
            setPage(1);
          }}
        />
      </Tooltip>
    );
  }
  const [editors, setEditors] = useState<Map<string, Set<EditField>>>(
    new Map()
  );

  const accents = { gb: 0, us: 0, none: 0 };
  for (const row of displayedRows) accents[voiceAccent(row)]++;
  function toggleEditor(alias: string, field: EditField, open: boolean) {
    setEditors((previous) => {
      const next = new Map(previous);
      const active = new Set(previous.get(alias));
      if (open) active.add(field);
      else active.delete(field);
      if (active.size) next.set(alias, active);
      else next.delete(alias);
      return next;
    });
  }
  const editingDisabled =
    settingsPending || metadataUnavailable || !canEditMetadata;
  function editable(
    voice: AdminSpeechVoice,
    field: EditField,
    content: ReactNode
  ) {
    if (!canEditMetadata) return content;
    const unsupported =
      field === "accent" && metadata.get(voice.alias)?.accent_revision == null;
    const label = t("edit_voice_field", {
      name: voice.display_name,
      field: t(field)
    });
    return (
      <div className="voice-catalog-editable">
        {content}
        <Tooltip
          title={
            metadataUnavailable
              ? t("retry_loading_information")
              : unsupported
                ? t(
                    "accent_classification_cannot_be_changed_for_this_voice_yet"
                  )
                : label
          }
        >
          <Button
            size="small"
            type="text"
            icon={<PencilIcon />}
            aria-label={label}
            disabled={
              unsupported ||
              editingDisabled ||
              editors.get(voice.alias)?.has(field)
            }
            onClick={() => toggleEditor(voice.alias, field, true)}
          />
        </Tooltip>
      </div>
    );
  }
  function actions(voice: AdminSpeechVoice) {
    const showPanel = (key: VoicePanel) => {
      // 菜单会卸载，先让抽屉记录仍在行内的触发按钮。
      moreButtons.current.get(voice.alias)?.focus({ preventScroll: true });
      onDetails(voice, key);
    };
    const info = metadata.get(voice.alias);
    return (
      <div className="voice-catalog-actions">
        <Button
          type="link"
          size="small"
          disabled={settingsPending}
          aria-label={t("adjust_voice", { name: voice.display_name })}
          onClick={() => onDetails(voice)}
        >
          {t("adjust")}
        </Button>
        <Dropdown
          placement="bottomRight"
          trigger={["click"]}
          disabled={settingsPending}
          menu={{
            items: [
              {
                key: "info",
                icon: <InfoIcon />,
                label: t("catalog_info"),
                onClick: () => showPanel("info")
              },
              {
                key: "notes",
                icon: <HeadphonesIcon />,
                label: t("my_listening_notes"),
                onClick: () => showPanel("notes")
              },
              ...(canEditMetadata
                ? editFields.map((field) => ({
                    key: field,
                    icon:
                      field === "description" ? (
                        <PencilIcon />
                      ) : (
                        <AudioLinesIcon />
                      ),
                    label: t("edit_field", {
                      field:
                        field === "description"
                          ? t("chinese_description")
                          : t("accent_classification")
                    }),
                    disabled:
                      editingDisabled ||
                      editors.get(voice.alias)?.has(field) ||
                      (field === "accent" && info?.accent_revision == null),
                    onClick: () => toggleEditor(voice.alias, field, true)
                  }))
                : [])
            ]
          }}
        >
          <Button
            type="text"
            size="small"
            ref={(node) => {
              if (node) moreButtons.current.set(voice.alias, node);
              else moreButtons.current.delete(voice.alias);
            }}
            icon={<EllipsisIcon />}
            aria-label={t("catalog_more", { name: voice.display_name })}
            aria-haspopup="menu"
            disabled={settingsPending}
          />
        </Dropdown>
      </div>
    );
  }
  type Column = TableColumnsType<AdminSpeechVoice>[number];
  const voiceColumn: Column = {
    key: "voice",
    fixed: "left",
    width: columnWidths.voice,
    title: (
      <span className="voice-catalog-sort-heading">
        {t("voice")}
        {sortButton("name")}
      </span>
    ),
    onHeaderCell: () => ({ "aria-sort": sortOrder("name") }),
    render: (_, voice) => {
      const blocked = voice.synthesis_available === false;
      const pending = pendingVoice === voice.alias;
      const state = activeVoice === voice.alias ? audioState : undefined;
      const [icon, label] = pending
        ? ([<XIcon />, "catalog_stop"] as const)
        : state === "playing"
          ? ([<PauseIcon />, "catalog_pause"] as const)
          : state === "paused"
            ? ([<PlayIcon />, "catalog_resume"] as const)
            : ([<Volume2Icon />, "audition_voice"] as const);
      return (
        <div className="voice-catalog-person">
          <GatedButton
            className="voice-catalog-play"
            shape="circle"
            classNames={{ root: "voice-accent-" + voiceAccent(voice) }}
            type="text"
            icon={icon}
            aria-label={t(label, { name: voice.display_name })}
            disabled={
              !canGenerate ||
              !(isVoiceTextValid?.(voice) ?? validText) ||
              settingsPending ||
              blocked
            }
            reason={
              blocked
                ? t(
                    "synthesis_is_not_enabled_for_this_voice_or_language_its_capabilit"
                  )
                : !canGenerate
                  ? t(
                      "lexicon_viewing_and_speech_generation_permissions_are_required"
                    )
                  : settingsPending
                    ? t("loading_personal_voice_settings")
                    : t("enter_1_500_characters_of_preview_text")
            }
            onClick={() => onAudition(voice)}
          />
          <div className="voice-catalog-identity">
            <div className="voice-catalog-name">
              <Tooltip title={voice.metadata?.provider_voice_id ?? voice.alias}>
                <span>
                  <VoiceName voice={voice} />
                </span>
              </Tooltip>
              {voice.is_common && (
                <Tooltip title={t("common")}>
                  <BookmarkIcon size={14} role="img" aria-label={t("common")} />
                </Tooltip>
              )}
            </div>
            {trialVoiceAliases?.has(voice.alias) && (
              <Tooltip
                title={t(
                  "this_voice_s_preview_draft_is_kept_for_this_page_session"
                )}
              >
                <Tag>{t("current_preview")}</Tag>
              </Tooltip>
            )}
            {blocked && <Tag color="warning">{t("catalog_unavailable")}</Tag>}
          </div>
        </div>
      );
    }
  };
  // 音色与操作是常驻入口，仅中间资料列参与词库的列偏好。
  const details: (Column & { key: string; title: string; width: number })[] = [
    {
      key: "accent",
      title: t("accent_classification"),
      width: columnWidths.accent,
      render: (_, voice) =>
        editable(voice, "accent", <VoiceAccentLabel voice={voice} />)
    },
    {
      key: "locale",
      title: t("catalog_locale"),
      width: columnWidths.locale,
      render: (_, voice) => voiceLocale(voice, i18n.language, t)
    },
    {
      key: "age",
      width: columnWidths.age,
      title: t("age_group"),
      onHeaderCell: () => ({ "aria-sort": sortOrder("age") }),
      render: (_, voice) => voiceAge(voice, t)
    },
    {
      key: "description",
      title: t("catalog_description"),
      width: columnWidths.description,
      render: (_, voice) => {
        const info = metadata.get(voice.alias);
        return (
          <div className="voice-catalog-summary">
            {editable(
              voice,
              "description",
              preview(voiceDescription(voice, info, t))
            )}
            {!!info?.notes && (
              <p className="voice-catalog-notes">
                {preview(t("listening_notes", { notes: info.notes }))}
              </p>
            )}
          </div>
        );
      }
    },
    {
      key: "scenario",
      title: t("suggested_scenarios"),
      width: columnWidths.scenario,
      render: (_, voice) =>
        preview(list(voice.metadata?.scenarios, scenarioNames, t))
    },
    {
      key: "model",
      title: t("model"),
      width: columnWidths.model,
      render: (_, voice) => preview(voiceModel(voice, t))
    },
    {
      key: "gender",
      title: t("gender"),
      width: 110,
      render: (_, voice) => voiceGender(voice, t)
    },
    {
      key: "style",
      title: t("available_styles"),
      width: 178,
      render: (_, voice) =>
        preview(list(["neutral", ...voice.capabilities.styles], styleNames, t))
    },
    {
      key: "role",
      title: t("available_roles"),
      width: 150,
      render: (_, voice) => preview(voiceRoles(voice, t))
    },
    {
      key: "id",
      title: t("catalog_id"),
      width: 236,
      render: (_, voice) =>
        preview(voice.metadata?.provider_voice_id ?? voice.alias)
    }
  ];
  const actionsColumn: Column = {
    key: "actions",
    title: t("actions"),
    fixed: "right",
    width: columnWidths.actions,
    render: (_, voice) => actions(voice)
  };
  const preferences = useColumnSettings(
    "voice-library",
    details.map(({ key, title }) => ({
      key,
      label: title,
      visible: !["gender", "style", "role", "id"].includes(key),
      fixed: false
    }))
  );
  const middle: Column[] = preferences.columns
    .filter((pref) => pref.visible)
    .map(({ key, fixed }) => {
      const column = details.find((item) => item.key === key)!;
      return {
        ...column,
        fixed,
        title:
          key === "age" ? (
            <span className="voice-catalog-sort-heading">
              {column.title}
              {sortButton("age")}
            </span>
          ) : (
            column.title
          )
      };
    });
  const shown = [voiceColumn, ...middle, actionsColumn];
  const minWidth = shown.reduce((sum, column) => sum + Number(column.width), 0);
  const pinnedWidth = shown.reduce(
    (sum, column) => (column.fixed ? sum + Number(column.width) : sum),
    0
  );
  const overflow = width > 0 && minWidth > width && pinnedWidth >= width;
  // 让未固定的介绍列吸收桌面余量，避免固定列偏移与实际宽度不一致。
  const fill =
    middle.find((c) => c.key === "description" && !c.fixed) ??
    middle.find((c) => !c.fixed);
  if (fill) fill.width = undefined;
  return (
    <>
      <PageHeader
        title={t("voice_library")}
        className="voice-catalog-header"
        actions={refreshButton}
      >
        {!loading && !loadError && (
          <div
            className="voice-catalog-stats"
            aria-label={t("catalog_totals")}
            role="group"
          >
            <span>
              {t("voice")}
              <strong>{displayedRows.length}</strong>
            </span>
            {accentKeys.map((key) => (
              <span key={key}>
                {voiceLabel(accentNames[key], t)}
                <strong>{accents[key]}</strong>
              </span>
            ))}
          </div>
        )}
      </PageHeader>
      {notices}
      {!canEditMetadata && editors.size > 0 && (
        <Alert showIcon type="warning" title={t("catalog_revoked")} />
      )}
      {loadError}
      <VoiceCatalogFilters
        voices={voices}
        loading={loading}
        metadataEditing={metadataEditing}
        query={query}
        commonOnly={commonOnly}
        filters={filters}
        reset={reset}
        setQuery={(value) => {
          setQuery(value);
          setPage(1);
        }}
        setCommonOnly={(value) => {
          setCommonOnly(value);
          setPage(1);
        }}
        setFilters={(values) => {
          setFilters(values);
          setPage(1);
        }}
      />
      <Card className="voice-catalog-results">
        <AdminTableToolbar
          columnSettings={
            <AdminControls componentDisabled={metadataEditing || undefined}>
              <ColumnSettings
                key={metadataEditing ? "locked" : "ready"}
                icon={<Settings2Icon />}
                columns={preferences.columns}
                onChange={preferences.update}
                onReset={preferences.reset}
                fixedOverflow={overflow}
              />
            </AdminControls>
          }
        >
          {toolbar}
        </AdminTableToolbar>
        {playback}
        <section
          className="voice-catalog"
          ref={catalogRef}
          aria-label={t("voice_library")}
        >
          {loading ? (
            <Skeleton active paragraph={{ rows: 7 }} />
          ) : (
            (!loadError || !!voices.length) && (
              <Table<AdminSpeechVoice>
                className="voice-catalog-table"
                aria-label={t("voices")}
                rowKey="alias"
                size="small"
                tableLayout="fixed"
                scroll={{ x: minWidth }}
                pagination={false}
                columns={
                  overflow
                    ? shown.map((column) => ({ ...column, fixed: false }))
                    : shown
                }
                dataSource={displayedRows.slice(
                  (currentPage - 1) * pageSize,
                  currentPage * pageSize
                )}
                rowClassName={(voice) =>
                  voice.alias === activeVoice ? "ui-table-row-active" : ""
                }
                expandable={{
                  showExpandColumn: false,
                  expandedRowKeys: [...editors.keys()],
                  expandedRowRender: (voice) =>
                    [...(editors.get(voice.alias) ?? [])].map((field) => (
                      <VoiceMetadataEditor
                        key={field}
                        voice={voice}
                        item={metadata.get(voice.alias)}
                        field={field}
                        disabled={editingDisabled}
                        onStateChange={onMetadataEditorChange}
                        onClose={() => toggleEditor(voice.alias, field, false)}
                      />
                    ))
                }}
                locale={{
                  emptyText: (
                    <TableEmptyState
                      filtered={hasFilters && !!voices.length}
                      onResetFilters={reset}
                      message={t(
                        "no_voices_are_available_ask_an_administrator_to_check_the_speech_"
                      )}
                    />
                  )
                }}
              />
            )
          )}
          {!!displayedRows.length && (
            <div className="voice-catalog-footer">
              <Pagination
                disabled={metadataEditing}
                className="voice-catalog-pagination"
                current={currentPage}
                pageSize={pageSize}
                total={displayedRows.length}
                onChange={(next, size) => {
                  setPage(size === pageSize ? next : 1);
                  setPageSize(size);
                }}
                showSizeChanger
                pageSizeOptions={[10, 20, 50]}
                showTotal={(total) => t("voice_count", { count: total })}
              />
            </div>
          )}
        </section>
      </Card>
    </>
  );
}
