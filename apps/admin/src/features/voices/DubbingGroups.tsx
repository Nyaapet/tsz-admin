import {
  useVoiceTranslation,
  VoiceText,
  voiceMessage,
  useVoiceMessageState,
  voiceMessageText,
  voiceLabel,
  type VoiceMessageValue
} from "./i18n";
import { AudioPlayButton } from "@tsz/ui/admin/controls";
import { speechAccentGroup } from "@tsz/shared";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Trash2Icon,
  PencilIcon,
  GripVerticalIcon,
  EyeIcon,
  PlusIcon
} from "lucide-react";
import {
  replaceEqualDeep,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import { HttpError } from "@tsz/api-client";
import type {
  AdminDubbingGroupsV3Response,
  AdminDubbingRecommendation,
  AdminSpeechVoice
} from "@tsz/types";
import {
  EmptyState,
  Alert,
  Button,
  Card,
  PageHeader,
  Space,
  Tag,
  Typography,
  RetryAlert
} from "@tsz/ui/admin/display";
import { App, Modal } from "@tsz/ui/admin/overlays";
import { Checkbox, Form, Input, Select } from "@tsz/ui/admin/forms";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReloadProtection } from "@tsz/shared/recovery";
import { useBlocker } from "react-router-dom";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { useDubbingDrafts } from "./DubbingDrafts";
import { DubbingAudioUpdates } from "./DubbingAudioUpdates";
import {
  dubbingGroupsKey,
  MAX_RECOMMENDATIONS_PER_SIDE,
  recommendationError,
  recommendationVoiceCounts,
  recommendationVoiceIdentity,
  sideName,
  sides,
  type DubbingDraft,
  type DubbingSide
} from "./dubbing-model";
import { RecommendationEditor } from "./RecommendationEditor";
import { VoiceName, VoiceRate, VoiceVolume } from "./VoiceDisplay";
import { DubbingSavedPreview } from "./DubbingSavedPreview";
import { GroupStats, GroupNumber, GroupLocator } from "./DubbingOverview";
import { DubbingRecommendationActions } from "./DubbingRecommendationActions";
import "./dubbing-groups.css";

const areas = [
  { value: "word", label: "词形拼写" },
  { value: "azure", label: "Azure IPA／UPS" },
  { value: "grammar", label: "词性的语法结构" },
  { value: "meaning", label: "英文释义语句" },
  { value: "example", label: "多维例句" }
];
type Editing = {
  group: DubbingDraft;
  initial?: AdminDubbingRecommendation;
  side: DubbingSide;
};

export function DubbingGroups({
  auditionPanel,
  auditioning,
  catalogLoading,
  catalogError,
  catalogMissing,
  voices,
  onAudition,
  canAudition,
  onInvalidatePreview,
  onDirtyChange
}: {
  auditionPanel: (tools: ReactNode, retry?: () => void) => ReactNode;
  auditioning?: boolean;
  catalogLoading?: boolean;
  catalogError?: ReactNode;
  catalogMissing?: boolean;
  voices: AdminSpeechVoice[];
  onAudition: (
    voice: AdminSpeechVoice,
    item: AdminDubbingRecommendation
  ) => void;
  canAudition: boolean;
  onInvalidatePreview: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useVoiceTranslation();
  const areaOptions = areas.map((option) => ({
    ...option,
    label: voiceLabel(option.label, t)
  }));
  const accountId = useAuthStore((state) => state.profile?.id);
  const canEdit = usePermission("speech.global_dubbing");
  const client = useQueryClient();
  const { modal } = App.useApp();
  const groupsKey = dubbingGroupsKey(accountId);
  const groups = useQuery({
    queryKey: groupsKey,
    queryFn: ({ signal }) => api.speech.groupsV3(signal),
    retry: false,
    structuralSharing: (previous, incoming) => {
      const cached = previous as AdminDubbingGroupsV3Response | undefined;
      const result = incoming as AdminDubbingGroupsV3Response;
      return cached && cached.revision > result.revision
        ? cached
        : replaceEqualDeep(cached, result);
    }
  });
  const [drafts, setDrafts] = useDubbingDrafts();
  const [savingId, setSavingId] = useState<string>();
  const [error, setError] = useVoiceMessageState();
  const [saveErrors, setSaveErrors] = useState<
    Record<string, { message: VoiceMessageValue; conflict: boolean }>
  >({});
  const [saved, setSaved] = useVoiceMessageState();
  const [editing, setEditing] = useState<Editing>();
  const [dragging, setDragging] = useState<{
    groupId: string;
    side: DubbingSide;
    id: string;
  }>();
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    after: boolean;
  }>();
  const [settingsGroup, setSettingsGroup] = useState<DubbingDraft>();
  const [settingsCreating, setSettingsCreating] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const createdGroup = useRef<string | undefined>(undefined);
  const panelRefs = useRef(new Map<string, HTMLDivElement>());
  const [auditionTarget, setAuditionTarget] = useState<{
    groupId: string;
    side: DubbingSide;
    item: AdminDubbingRecommendation;
    voice: AdminSpeechVoice;
  }>();
  const [compareId, setCompareId] = useState<string>();
  const [previewArea, setPreviewArea] = useState<string>();
  const [settingsForm] = Form.useForm<{ name: string; areas: string[] }>();
  const saving = !!savingId;
  const dirty = Object.keys(drafts).length > 0 || settingsDirty;
  const blocker = useBlocker(dirty || saving);
  useReloadProtection(
    "dubbing-groups",
    saving ? "saving" : dirty ? "dirty" : "clean"
  );
  useEffect(() => {
    onDirtyChange(dirty || saving);
    return () => onDirtyChange(false);
  }, [dirty, saving, onDirtyChange]);
  const current: DubbingDraft[] = [
    ...(groups.data?.groups.map((group) => drafts[group.id] ?? group) ?? []),
    ...Object.values(drafts).filter(
      (draft) => !groups.data?.groups.some((group) => group.id === draft.id)
    )
  ].sort((a, b) => Number(a.is_global) - Number(b.is_global));
  function change(
    id: string,
    update: (group: DubbingDraft) => DubbingDraft,
    editingSnapshot?: DubbingDraft
  ) {
    if (!canEdit || savingId === id) return;
    onInvalidatePreview();
    setDrafts((value) => {
      const draft = value[id];
      // 弹层编辑基于打开时的版本。回读更新后不能用新版 revision 提交旧表单。
      const base =
        draft ??
        editingSnapshot ??
        groups.data?.groups.find((group) => group.id === id);
      return base
        ? { ...value, [id]: update(draft ?? structuredClone(base)) }
        : value;
    });
    setGroupSaveError(id);
    setSaved(undefined);
  }
  function setGroupSaveError(
    id: string,
    message?: VoiceMessageValue,
    conflict = false
  ) {
    setSaveErrors((value) => {
      const next = { ...value };
      if (message) next[id] = { message, conflict };
      else delete next[id];
      return next;
    });
  }
  function discard(id: string) {
    onInvalidatePreview();
    setError(undefined);
    setGroupSaveError(id);
    setDrafts((value) => {
      const next = { ...value };
      delete next[id];
      return next;
    });
  }
  async function accept(result: AdminDubbingGroupsV3Response) {
    // 分组缺失触发的刷新继续读取，和保存响应按列表版本取舍。
    const refreshing = client.getQueryState(groupsKey)?.isInvalidated;
    await Promise.all([
      refreshing
        ? undefined
        : client.cancelQueries({ queryKey: groupsKey, exact: true }),
      client.cancelQueries({
        queryKey: ["admin-dubbing-groups", accountId],
        exact: true
      })
    ]);
    if (useAuthStore.getState().profile?.id !== accountId) return false;
    client.setQueryData(groupsKey, result);
    // 文本入口使用独立查询缓存，保存后重新读取推荐。
    void client.invalidateQueries({
      queryKey: ["admin-dubbing-groups", accountId],
      exact: true
    });
    return true;
  }
  async function save(id: string) {
    const draft = drafts[id];
    if (!draft || !canEdit || saving) return;
    if (!draft.name.trim()) {
      setGroupSaveError(id, voiceMessage("enter_a_group_name"));
      return;
    }
    const original = groups.data?.groups.find((g) => g.id === id);
    for (const side of sides) {
      const counts = recommendationVoiceCounts(draft[side], voices);
      for (const item of draft[side]) {
        const stored = original?.[side].find((value) => value.id === item.id);
        const voice = voices.find((voice) => voice.alias === item.voice_alias);
        if (
          (counts.get(recommendationVoiceIdentity(item.voice_alias, voice)) ??
            0) > 1
        ) {
          setGroupSaveError(
            id,
            voiceMessage("recommendation_voice_conflict", {
              voice: voice?.display_name ?? item.voice_alias
            })
          );
          return;
        }
        const issue = recommendationError(draft.name, side, item, voice);
        const retained =
          stored && item.selected === false
            ? { ...stored, selected: false }
            : stored;
        if (issue && JSON.stringify(retained) !== JSON.stringify(item)) {
          setGroupSaveError(id, {
            format: (t) =>
              recommendationError(draft.name, side, item, voice, t) ?? ""
          });
          return;
        }
      }
    }
    setSavingId(id);
    setError(undefined);
    setGroupSaveError(id);
    setSaved(undefined);
    try {
      const result = await api.speech.saveIndependentGroup(
        {
          group: {
            id,
            name: draft.name.trim(),
            areas: draft.areas,
            is_global: draft.is_global,
            uk: draft.uk,
            us: draft.us,
            revision: draft.revision
          },
          base_revision: draft.revision
        },
        draft.revision === 0 && !original
      );
      if (await accept(result)) {
        const accepted = client
          .getQueryData<AdminDubbingGroupsV3Response>(groupsKey)
          ?.groups.find((group) => group.id === id);
        const submitted = result.groups.find((group) => group.id === id);
        // 列表可能因其他组更新而更晚。仅在当前组也被取代或删除时保留草稿。
        if (!accepted || !submitted || accepted.revision !== submitted.revision)
          return;
        discard(id);
        setSaved(voiceMessage("group_saved", { name: draft.name.trim() }));
      }
    } catch (cause) {
      setGroupSaveError(
        id,
        cause instanceof HttpError &&
          cause.meta?.code === "duplicate_dubbing_voice"
          ? cause.message
          : cause instanceof HttpError && cause.status === 409
            ? voiceMessage(
                "this_group_changed_or_its_name_is_in_use_all_drafts_have_been_kep"
              )
            : voiceMessage(
                "could_not_save_all_drafts_in_this_group_have_been_kept_try_again"
              ),
        cause instanceof HttpError &&
          cause.status === 409 &&
          cause.meta?.code !== "duplicate_dubbing_voice"
      );
    } finally {
      setSavingId(undefined);
    }
  }
  async function reorder(id: string, direction: number) {
    const snapshot = groups.data;
    if (!snapshot || !canEdit || saving) return;
    const order = snapshot.groups.map((g) => g.id);
    const index = order.indexOf(id),
      target = index + direction;
    if (
      index < 0 ||
      target < 0 ||
      target >= order.length ||
      snapshot.groups[index]?.is_global ||
      snapshot.groups[target]?.is_global
    )
      return;
    [order[index], order[target]] = [order[target]!, order[index]!];
    setSavingId("order");
    setError(undefined);
    setSaved(undefined);
    try {
      if (
        await accept(
          await api.speech.saveGroupOrder({
            group_ids: order,
            base_revision: snapshot.order_revision
          })
        )
      )
        setSaved(
          voiceMessage(
            "group_order_saved_incomplete_content_remains_in_each_group_s_draf"
          )
        );
    } catch (cause) {
      setError(
        cause instanceof HttpError && cause.status === 409
          ? voiceMessage(
              "the_group_set_or_order_changed_the_order_was_not_saved_all_drafts"
            )
          : voiceMessage(
              "could_not_save_the_order_all_drafts_have_been_kept_try_again"
            )
      );
    } finally {
      setSavingId(undefined);
    }
  }
  function addGroup() {
    if (!canEdit || saving || current.filter((g) => !g.is_global).length >= 5)
      return;
    onInvalidatePreview();
    const group: DubbingDraft = {
      id: newWordNodeId(),
      name: t("new_group"),
      areas: [],
      uk: [],
      us: [],
      revision: 0,
      is_global: false
    };
    setDrafts((v) => ({ ...v, [group.id]: group }));
    openSettings(group, true);
  }
  function removeGroup(group: DubbingDraft) {
    modal.confirm({
      title: <VoiceText message="delete_group" params={{ name: group.name }} />,
      content: (
        <VoiceText message="other_applicable_groups_or_global_defaults_will_be_used_published" />
      ),
      okText: <VoiceText message="delete_group_label" />,
      okButtonProps: { danger: true },
      autoFocusButton: "cancel",
      cancelText: <VoiceText message="cancel" />,
      onOk: async () => {
        if (!canEdit || saving) return;
        const stored = groups.data?.groups.find((g) => g.id === group.id);
        if (!stored) {
          discard(group.id);
          cancelSettings();
          return;
        }
        setSavingId(group.id);
        try {
          if (
            await accept(
              await api.speech.deleteGroupV3(group.id, group.revision)
            )
          ) {
            discard(group.id);
            cancelSettings();
          }
        } catch (cause) {
          setError(
            cause instanceof HttpError && cause.status === 409
              ? voiceMessage(
                  "the_group_changed_and_was_not_deleted_all_drafts_have_been_kept_r"
                )
              : voiceMessage("could_not_delete_the_current_draft_has_been_kept")
          );
        } finally {
          setSavingId(undefined);
        }
      }
    });
  }
  function updateSide(
    groupId: string,
    side: DubbingSide,
    update: (
      items: AdminDubbingRecommendation[]
    ) => AdminDubbingRecommendation[]
  ) {
    change(groupId, (group) => ({ ...group, [side]: update(group[side]) }));
  }
  function moveRecommendation(
    groupId: string,
    side: DubbingSide,
    id: string,
    targetId: string,
    after: boolean
  ) {
    if (!canEdit || saving || id === targetId) return;
    const items = current.find((group) => group.id === groupId)?.[side];
    if (!items) return;
    const from = items.findIndex((item) => item.id === id);
    const target = items.findIndex((item) => item.id === targetId);
    if (from < 0 || target < 0) return;
    const to = target + Number(after) - Number(from < target);
    if (from === to) return;
    updateSide(groupId, side, (values) => {
      const next = [...values];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  }
  function finishDrag() {
    setDragging(undefined);
    setDropTarget(undefined);
  }
  const editingGroup =
    editing &&
    (current.find((group) => group.id === editing.group.id) ?? editing.group);
  const editingItems = editing && editingGroup?.[editing.side];
  const editingItemId = editing?.initial?.id;
  const editingSubmissionError =
    editingItemId && !editingItems?.some((item) => item.id === editingItemId)
      ? t("recommendation_removed")
      : undefined;
  function saveRecommendations(recommendations: AdminDubbingRecommendation[]) {
    if (!editing || !canEdit || saving || editingSubmissionError) return;
    const { group, side, initial } = editing;
    const item = initial ? recommendations[0] : undefined;
    if (initial && !item) return;
    change(
      group.id,
      (base) => {
        const items = base[side];
        const next = item
          ? items.map((value) => (value.id === item.id ? item : value))
          : [...items, ...recommendations];
        return { ...base, [side]: next };
      },
      initial ? group : editingGroup
    );
    setEditing(undefined);
  }
  const matching =
    groups.data?.groups.filter(
      (group) => !group.is_global && group.areas.includes(previewArea ?? "")
    ) ?? [];
  const previewGroups =
    compareId !== undefined
      ? (groups.data?.groups.filter((group) => group.id === compareId) ?? [])
      : matching.length
        ? matching
        : (groups.data?.groups.filter((group) => group.is_global) ?? []);
  function closePreview() {
    setCompareId(undefined);
    setPreviewArea(undefined);
  }
  function openSettings(group: DubbingDraft, creating = false) {
    settingsForm.setFieldsValue({ name: group.name, areas: group.areas });
    setSettingsDirty(false);
    setSettingsCreating(creating);
    setSettingsGroup(group);
  }
  function cancelSettings() {
    if (settingsGroup && settingsCreating) discard(settingsGroup.id);
    setSettingsDirty(false);
    setSettingsCreating(false);
    setSettingsGroup(undefined);
  }
  function recommendations(group: DubbingDraft, editable: boolean) {
    const voiceCounts = {
      uk: recommendationVoiceCounts(group.uk, voices),
      us: recommendationVoiceCounts(group.us, voices)
    };
    return (
      <div className="dubbing-independent-lists">
        {sides.map((side) => (
          <section key={side} aria-label={`${group.name} ${sideName(side, t)}`}>
            <div className="dubbing-list-heading">
              <div className="dubbing-side-summary">
                <i
                  aria-hidden="true"
                  className={`voice-accent-dot voice-accent-${side}`}
                />
                <h3>{sideName(side, t)}</h3>
                <span>
                  {t("selected")}{" "}
                  {group[side].filter((item) => item.selected !== false).length}{" "}
                  / {group[side].length}
                </span>
              </div>
              {canEdit && (
                <Button
                  type="link"
                  data-add-recommendation=""
                  size="small"
                  icon={
                    group[side].length < MAX_RECOMMENDATIONS_PER_SIDE ? (
                      <PlusIcon aria-hidden />
                    ) : undefined
                  }
                  disabled={
                    !editable ||
                    group[side].length >= MAX_RECOMMENDATIONS_PER_SIDE
                  }
                  onClick={() => {
                    onInvalidatePreview();
                    setEditing({ group, side });
                  }}
                >
                  {t(
                    group[side].length >= MAX_RECOMMENDATIONS_PER_SIDE
                      ? "side_limit"
                      : "add_recommendation"
                  )}
                </Button>
              )}
            </div>
            <div className="dubbing-lists-scroll">
              <table
                hidden={!group[side].length}
                className="dubbing-side-table"
                aria-label={t("side_recommendations", {
                  side: sideName(side, t),
                  name: group.name
                })}
              >
                <thead>
                  <tr>
                    <th scope="col">{t("use_recommendation")}</th>
                    <th scope="col">{t("order")}</th>
                    <th scope="col">{t("voice")}</th>
                    <th scope="col">{t("recommendation_column")}</th>
                    <th scope="col">{t("rate")}</th>
                    <th scope="col">{t("volume_column")}</th>
                    {canEdit && <th scope="col">{t("actions")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {group[side].map((item, index) => {
                    const voice = voices.find(
                      (voice) => voice.alias === item.voice_alias
                    );
                    const issue = recommendationError(
                      group.name,
                      side,
                      item,
                      voice,
                      t
                    );
                    const duplicate =
                      (voiceCounts[side].get(
                        recommendationVoiceIdentity(item.voice_alias, voice)
                      ) ?? 0) > 1;
                    const accent = voice
                      ? speechAccentGroup(voice.locale, voice.accent)
                      : "other";
                    const canReorder = editable && group[side].length > 1;
                    const sameList =
                      editable &&
                      dragging?.groupId === group.id &&
                      dragging.side === side;
                    const dropPosition =
                      sameList && dropTarget?.id === item.id
                        ? dropTarget.after
                          ? "after"
                          : "before"
                        : undefined;
                    return (
                      <tr
                        key={item.id}
                        data-recommendation-id={item.id}
                        draggable={canReorder}
                        aria-current={
                          auditioning &&
                          auditionTarget?.groupId === group.id &&
                          auditionTarget.side === side &&
                          auditionTarget.item.id === item.id
                            ? true
                            : undefined
                        }
                        className={
                          sameList && dragging.id === item.id
                            ? "dubbing-recommendation-dragging"
                            : undefined
                        }
                        data-drop-position={dropPosition}
                        onDragStart={(event) => {
                          const control = (event.target as HTMLElement).closest(
                            'input, textarea, button, a, [role="checkbox"]'
                          );
                          if (
                            !canReorder ||
                            (control &&
                              !control.hasAttribute("data-dubbing-drag-handle"))
                          ) {
                            event.preventDefault();
                            return;
                          }
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", item.id);
                          event.dataTransfer.setDragImage(
                            event.currentTarget,
                            24,
                            24
                          );
                          setDragging({
                            groupId: group.id,
                            side,
                            id: item.id
                          });
                        }}
                        onDragEnd={finishDrag}
                        onDragOver={(event) => {
                          if (!sameList || dragging.id === item.id) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          const rect =
                            event.currentTarget.getBoundingClientRect();
                          setDropTarget({
                            id: item.id,
                            after: event.clientY > rect.top + rect.height / 2
                          });
                        }}
                        onDragLeave={(event) => {
                          if (
                            !event.currentTarget.contains(
                              event.relatedTarget as Node | null
                            )
                          )
                            setDropTarget(undefined);
                        }}
                        onDrop={(event) => {
                          if (!sameList) return;
                          event.preventDefault();
                          const rect =
                            event.currentTarget.getBoundingClientRect();
                          moveRecommendation(
                            group.id,
                            side,
                            dragging.id,
                            item.id,
                            event.clientY > rect.top + rect.height / 2
                          );
                          finishDrag();
                        }}
                      >
                        <td>
                          <Checkbox
                            aria-label={t("select_side_recommendation", {
                              side: sideName(side, t),
                              name: item.name
                            })}
                            disabled={!editable}
                            checked={item.selected !== false}
                            onChange={(event) =>
                              updateSide(group.id, side, (items) =>
                                items.map((value) =>
                                  value.id === item.id
                                    ? {
                                        ...value,
                                        selected: event.target.checked
                                      }
                                    : value
                                )
                              )
                            }
                          />
                        </td>
                        <td>
                          <div className="dubbing-item-order">
                            <span>{index + 1}</span>
                            {editable && (
                              <Button
                                size="small"
                                type="text"
                                data-dubbing-drag-handle=""
                                aria-label={t("drag_recommendation", {
                                  side: sideName(side, t),
                                  name: item.name
                                })}
                                title={t("drag_recommendation_help")}
                                icon={<GripVerticalIcon aria-hidden />}
                                draggable={canReorder}
                                disabled={!canReorder}
                                onKeyDown={(event) => {
                                  const direction =
                                    event.key === "ArrowUp"
                                      ? -1
                                      : event.key === "ArrowDown"
                                        ? 1
                                        : 0;
                                  const target = group[side][index + direction];
                                  if (!direction || !target) return;
                                  event.preventDefault();
                                  moveRecommendation(
                                    group.id,
                                    side,
                                    item.id,
                                    target.id,
                                    direction > 0
                                  );
                                }}
                              />
                            )}
                          </div>
                        </td>
                        <td>
                          <div
                            className="dubbing-item-voice"
                            title={issue ?? undefined}
                          >
                            <AudioPlayButton
                              type="text"
                              size="small"
                              label={t("audition_side", {
                                side: sideName(side, t),
                                name: item.name
                              })}
                              className={`voice-accent-${accent}`}
                              disabled={!canAudition || !!issue || duplicate}
                              onPlay={() => {
                                if (!voice) return;
                                setAuditionTarget({
                                  groupId: group.id,
                                  side,
                                  item,
                                  voice
                                });
                                onAudition(voice, item);
                              }}
                            />
                            <span className="dubbing-side-identity">
                              {voice ? (
                                <VoiceName voice={voice} />
                              ) : (
                                <span>
                                  {t("unavailable_voice", {
                                    alias: item.voice_alias
                                  })}
                                </span>
                              )}
                            </span>
                          </div>
                          {issue && (
                            <Typography.Text
                              type="danger"
                              className="dubbing-item-issue"
                            >
                              {issue}
                            </Typography.Text>
                          )}
                          {duplicate && (
                            <Typography.Text
                              type="danger"
                              className="dubbing-item-issue"
                            >
                              {t("recommendation_duplicate_voice")}
                            </Typography.Text>
                          )}
                        </td>
                        <td>
                          {canEdit ? (
                            <div
                              className="dubbing-name-field"
                              data-name={item.name}
                            >
                              <Input.TextArea
                                rows={1}
                                disabled={!editable}
                                className="dubbing-name"
                                aria-label={`${sideName(side, t)} ${index + 1} ${t("recommendation_name")}`}
                                value={item.name}
                                title={item.name}
                                maxLength={40}
                                onKeyDown={(event) => {
                                  if (
                                    event.key === "Enter" &&
                                    !event.nativeEvent.isComposing
                                  )
                                    event.preventDefault();
                                }}
                                onChange={(event) =>
                                  updateSide(group.id, side, (items) =>
                                    items.map((value) =>
                                      value.id === item.id
                                        ? {
                                            ...value,
                                            name: event.target.value.replace(
                                              /[\r\n]/g,
                                              ""
                                            )
                                          }
                                        : value
                                    )
                                  )
                                }
                              />
                            </div>
                          ) : (
                            item.name
                          )}
                        </td>
                        <td>
                          <VoiceRate parameters={item.parameters} />
                        </td>
                        <td>
                          <VoiceVolume parameters={item.parameters} />
                        </td>
                        {canEdit && (
                          <td>
                            <DubbingRecommendationActions
                              name={item.name}
                              side={sideName(side, t)}
                              disabled={!editable}
                              onEdit={() => {
                                onInvalidatePreview();
                                setEditing({ group, side, initial: item });
                              }}
                              onMoveUp={
                                index > 0
                                  ? () =>
                                      moveRecommendation(
                                        group.id,
                                        side,
                                        item.id,
                                        group[side][index - 1]!.id,
                                        false
                                      )
                                  : undefined
                              }
                              onMoveDown={
                                index + 1 < group[side].length
                                  ? () =>
                                      moveRecommendation(
                                        group.id,
                                        side,
                                        item.id,
                                        group[side][index + 1]!.id,
                                        true
                                      )
                                  : undefined
                              }
                              onRemove={() =>
                                updateSide(group.id, side, (items) =>
                                  items.filter((value) => value.id !== item.id)
                                )
                              }
                            />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!group[side].length && (
              <EmptyState
                description={t("no_side_voices", {
                  side: sideName(side, t)
                })}
              />
            )}
          </section>
        ))}
      </div>
    );
  }

  function locateGroup(id: string) {
    const panel = panelRefs.current.get(id);
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView?.({ block: "start" });
  }

  function orderControls(group: DubbingDraft) {
    if (!canEdit || group.is_global) return null;
    const list = groups.data?.groups ?? [];
    const index = list.findIndex((item) => item.id === group.id);
    return (
      <div className="dubbing-order-controls">
        {[-1, 1].map((direction) => {
          const adjacent = list[index + direction];
          return (
            <Button
              key={direction}
              type="text"
              size="small"
              icon={direction < 0 ? <ArrowUpIcon /> : <ArrowDownIcon />}
              aria-label={t(
                direction < 0 ? "move_group_up" : "move_group_down",
                { name: group.name }
              )}
              disabled={saving || index < 0 || !adjacent || adjacent.is_global}
              onClick={() => void reorder(group.id, direction)}
            />
          );
        })}
      </div>
    );
  }

  function renderPage(content: ReactNode) {
    const ready = !!groups.data;
    // 只有原推荐和目录音色都仍在，才允许用户手动重试同一次试听。
    const retryAudition =
      auditionTarget &&
      canAudition &&
      voices.includes(auditionTarget.voice) &&
      current
        .find((group) => group.id === auditionTarget.groupId)
        ?.[auditionTarget.side].includes(auditionTarget.item)
        ? () => onAudition(auditionTarget.voice, auditionTarget.item)
        : undefined;
    const draftCount = Object.keys(drafts).length;
    const full = current.filter((group) => !group.is_global).length >= 5;
    return (
      <div className="dubbing-groups">
        <PageHeader
          className="dubbing-page-heading"
          title={t("group_dubbing")}
          actions={
            ready && (
              <Space wrap size={12}>
                {!!current.length && (
                  <Button
                    icon={<EyeIcon />}
                    disabled={catalogMissing}
                    onClick={() => setPreviewArea("word")}
                  >
                    {t("lexicon_preview")}
                  </Button>
                )}
                {canEdit && (
                  <Button
                    type="primary"
                    icon={<PlusIcon />}
                    title={full ? t("group_limit") : undefined}
                    disabled={saving || full || catalogMissing}
                    onClick={addGroup}
                  >
                    {t("add_group")}
                  </Button>
                )}
              </Space>
            )
          }
        >
          {ready && <GroupStats groups={current} dirtyCount={draftCount} />}
        </PageHeader>
        {ready && !canEdit && (
          <Alert
            type={dirty ? "warning" : "info"}
            showIcon
            title={t(dirty ? "group_revoked" : "group_readonly")}
            description={!dirty ? t("group_readonly_detail") : undefined}
          />
        )}
        {ready &&
          auditionPanel(
            current.length && !catalogMissing ? (
              <GroupLocator
                groups={current}
                drafts={drafts}
                onLocate={locateGroup}
                orderControls={canEdit ? orderControls : undefined}
              />
            ) : null,
            retryAudition
          )}
        {blocker.state === "blocked" && (
          <Modal
            open
            title={t("group_changes_have_not_been_saved")}
            onCancel={() => blocker.reset()}
            footer={
              <Space>
                <Button onClick={() => blocker.reset()}>
                  {t("continue_editing")}
                </Button>
                <Button
                  danger
                  disabled={saving}
                  onClick={() => {
                    setDrafts({});
                    blocker.proceed();
                  }}
                >
                  {t("discard_and_leave")}
                </Button>
              </Space>
            }
          >
            {draftCount
              ? t("draft_count_leave", { total: draftCount })
              : t("leaving_discards_the_current_group_drafts")}
          </Modal>
        )}
        {catalogError}
        {content}
      </div>
    );
  }

  const listError = groups.isError && (
    <RetryAlert
      showIcon
      title={t("could_not_load_groups_try_again")}
      retryLabel={t("try_again")}
      onRetry={() => void groups.refetch()}
    />
  );
  if (!groups.data) return renderPage(listError || <Card loading />);
  if (catalogMissing)
    return renderPage(catalogLoading ? <Card loading /> : listError);
  return renderPage(
    <>
      {listError}
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <Button onClick={() => void groups.refetch()}>{t("reload")}</Button>
          }
        />
      )}
      {saved && <Alert type="success" showIcon title={saved} />}
      <div className="dubbing-group-panels">
        {!current.length && (
          <Card>
            <EmptyState
              description={t("no_group_recommendations_configured")}
            />
          </Card>
        )}
        {current.map((group, groupIndex) => {
          const draft = drafts[group.id];
          const persisted = groups.data.groups.find((g) => g.id === group.id);
          const removed = !persisted && group.revision > 0;
          const superseded =
            !!draft && !!persisted && persisted.revision !== draft.revision;
          const editable = canEdit && !saving && !removed;
          const saveError = superseded
            ? { message: voiceMessage("newer_group"), conflict: true }
            : saveErrors[group.id];
          return (
            <Card
              key={group.id}
              role="region"
              tabIndex={-1}
              ref={(node) => {
                if (node) panelRefs.current.set(group.id, node);
                else panelRefs.current.delete(group.id);
              }}
              className="dubbing-group"
              data-group-id={group.id}
              aria-label={t("group_settings", { name: group.name })}
              title={
                <div className="dubbing-group-title">
                  <GroupNumber group={group} index={groupIndex} />
                  <h2>{group.name}</h2>
                  {draft && <Tag color="warning">{t("unsaved")}</Tag>}
                  <div className="dubbing-group-areas">
                    {group.is_global ? (
                      <>
                        <Tag>{t("global_fallback")}</Tag>
                        <Typography.Text type="secondary">
                          {t("global_usage")}
                        </Typography.Text>
                      </>
                    ) : group.areas.length ? (
                      group.areas.map((id) => (
                        <Tag key={id}>
                          {areaOptions.find((area) => area.value === id)
                            ?.label ?? id}
                        </Tag>
                      ))
                    ) : (
                      <Typography.Text type="secondary">
                        {t("no_areas_selected")}
                      </Typography.Text>
                    )}
                  </div>
                </div>
              }
              extra={
                canEdit &&
                !group.is_global && (
                  <div className="dubbing-group-tools">
                    {orderControls(group)}
                    <Button
                      type="text"
                      size="small"
                      icon={<PencilIcon />}
                      disabled={!editable}
                      onClick={() => openSettings(group)}
                    >
                      {t("edit_group")}
                    </Button>
                  </div>
                )
              }
            >
              {removed ? (
                <Alert
                  showIcon
                  type="warning"
                  title={t("group_gone")}
                  className="dubbing-group-save-error"
                />
              ) : (
                saveError && (
                  <Alert
                    type="error"
                    showIcon
                    title={voiceMessageText(saveError.message, t)}
                    className="dubbing-group-save-error"
                    action={
                      saveError.conflict && persisted ? (
                        <Button
                          onClick={() => {
                            setCompareId(group.id);
                            void groups.refetch();
                          }}
                        >
                          {t("view_saved")}
                        </Button>
                      ) : (
                        <Button onClick={() => void groups.refetch()}>
                          {t("reload")}
                        </Button>
                      )
                    }
                  />
                )
              )}
              {recommendations(group, editable)}
              {draft && (
                <div className="dubbing-group-footer">
                  <Typography.Text type="secondary">
                    {t("group_pending")}
                  </Typography.Text>
                  <Space>
                    <Button
                      type="text"
                      disabled={saving}
                      onClick={() => {
                        discard(group.id);
                        void groups.refetch();
                      }}
                    >
                      {t("discard_changes_9b7824")}
                    </Button>
                    <Button
                      className="dubbing-group-save"
                      loading={savingId === group.id}
                      disabled={!editable || superseded}
                      onClick={() => void save(group.id)}
                    >
                      {t("save_group")}
                    </Button>
                  </Space>
                </div>
              )}
              {canEdit && persisted && (
                <div className="dubbing-group-updates">
                  <DubbingAudioUpdates
                    groupId={group.id}
                    revision={group.revision}
                  />
                </div>
              )}
            </Card>
          );
        })}
      </div>
      <Modal
        open={!!settingsGroup}
        width={480}
        title={settingsCreating ? t("create_group") : t("edit_group")}
        onCancel={cancelSettings}
        afterClose={() => {
          if (createdGroup.current) locateGroup(createdGroup.current);
          createdGroup.current = undefined;
        }}
        footer={null}
        destroyOnHidden
      >
        <Form
          form={settingsForm}
          layout="vertical"
          disabled={!canEdit || saving}
          onValuesChange={() => setSettingsDirty(true)}
          onFinish={(value) => {
            if (!settingsGroup) return;
            if (settingsCreating) createdGroup.current = settingsGroup.id;
            change(
              settingsGroup.id,
              (group) => ({
                ...group,
                name: value.name.trim(),
                areas: value.areas
              }),
              settingsGroup
            );
            setSettingsDirty(false);
            setSettingsCreating(false);
            setSettingsGroup(undefined);
          }}
        >
          <Form.Item
            name="name"
            label={t("group_name")}
            rules={[
              {
                required: true,
                whitespace: true,
                message: <VoiceText message="enter_a_group_name_c4069d" />
              }
            ]}
          >
            <Input aria-label={t("group_name")} maxLength={30} />
          </Form.Item>
          <Form.Item name="areas" label={t("applicable_areas")}>
            <Select
              aria-label={t("areas")}
              mode="multiple"
              options={areaOptions}
            />
          </Form.Item>
          <div className="dubbing-settings-footer">
            <div>
              {settingsGroup &&
                groups.data.groups.some((g) => g.id === settingsGroup.id) && (
                  <Button
                    danger
                    type="text"
                    icon={<Trash2Icon aria-hidden />}
                    onClick={() => {
                      const group = current.find(
                        (g) => g.id === settingsGroup.id
                      );
                      if (group) removeGroup(group);
                    }}
                  >
                    {t("delete_group_label")}
                  </Button>
                )}
            </div>
            <Space>
              <Button disabled={saving} onClick={cancelSettings}>
                {t("cancel")}
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                disabled={!canEdit || saving}
              >
                {t("apply_to_this_group")}
              </Button>
            </Space>
          </div>
        </Form>
      </Modal>
      {editing && editingGroup && (
        <RecommendationEditor
          key={`${editing.group.id}-${editing.initial?.id ?? "new"}-${editing.side}`}
          voices={voices}
          groupName={editingGroup.name}
          initial={editing.initial ?? {}}
          side={editing.side}
          occupiedVoices={recommendationVoiceCounts(
            editingGroup[editing.side],
            voices,
            editing.initial?.id
          )}
          disabled={!canEdit || saving}
          submissionError={editingSubmissionError}
          onBeforeAudition={onInvalidatePreview}
          onCancel={() => setEditing(undefined)}
          {...(editing.initial
            ? { onSave: (item) => saveRecommendations([item]) }
            : {
                bulkAdd: {
                  remainingSlots: Math.max(
                    0,
                    MAX_RECOMMENDATIONS_PER_SIDE -
                      editingGroup[editing.side].length
                  ),
                  onSave: saveRecommendations
                }
              })}
        />
      )}
      <Modal
        open={previewArea !== undefined || compareId !== undefined}
        title={t(compareId ? "saved_version" : "lexicon_preview")}
        onCancel={closePreview}
        destroyOnHidden
        footer={<Button onClick={closePreview}>{t("understood")}</Button>}
        width={960}
      >
        {compareId === undefined && (
          <div className="dubbing-preview-area">
            <Typography.Text strong>{t("applicable_areas")}</Typography.Text>
            <Select
              aria-label={t("preview_area")}
              options={areaOptions}
              value={previewArea}
              onChange={setPreviewArea}
            />
          </div>
        )}
        <Typography.Text type="secondary">
          {compareId === undefined &&
            previewGroups[0]?.is_global &&
            t("global_in_use")}
          {t("saved_only")}
        </Typography.Text>
        {groups.isFetching ? (
          <Card loading />
        ) : (
          listError || (
            <DubbingSavedPreview
              groups={previewGroups}
              voices={voices}
              detailAreas={compareId ? areaOptions : undefined}
            />
          )
        )}
      </Modal>
    </>
  );
}
