import type { OpenFormContent } from "./formAccentEditors";
import { useOnlineVoiceDraft } from "@tsz/voice-editor/online-draft";
import {
  createLexiconEditorMessage as creationMessage,
  lexiconEditorMessageText as creationMessageText,
  type LexiconEditorMessage as CreationMessage
} from "../../i18n/editor";
import { primaryRegionalVariant, regionalVariants } from "@tsz/shared";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { useFormTypeLabel } from "../../part-of-speech/FormTypeLabels";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { localizedCatalogName } from "../../part-of-speech/catalog";
import { PlusIcon } from "lucide-react";
import {
  Alert,
  Button,
  Empty,
  Flex,
  Space,
  Typography
} from "@nyaapet/ui/admin/display";
import { Radio } from "@nyaapet/ui/admin/forms";
import type {
  DialectRulesV3,
  DraftFormsStepContentV3,
  FormTypeCatalogItem,
  PartOfSpeechCatalogItem,
  RichTextV2V3,
  V3DraftValidationIssue,
  WordFormGroupV3,
  WordPosFormsV3
} from "@tsz/types";
import {
  addFormGroup,
  deleteFormGroup,
  deleteGroupAndOrphanForms,
  normalizeGroupDialectRules,
  reorderFormGroups,
  type V3IdFactory,
  type V3StableVariantIdFactory
} from "../operations";
import { useState } from "react";
import type { ReactNode } from "react";
import { V3FormGroupCard } from "./V3FormGroupCard";
import { partOfSpeechLabel } from "../presentation";
import { groupDeleteReferenceCount, variantIdsOf } from "../referenceGuard";
import { useV3ReferenceGuard } from "../referenceGuardContext";
import { V3DisabledReason } from "./V3DisabledReason";
import { V3ReferenceBadge } from "./V3ReferenceBadge";
import { useDialectPreference } from "@/features/settings/useDialectPreference";
import { spellingAnnotationsEqual } from "@tsz/voice-editor/core";
import { spellingSpeechDialectEqual } from "../spellingSpeech";

function spellingRichValue(variant: {
  spelling: string;
  spelling_rich?: RichTextV2V3;
}): RichTextV2V3 {
  return (
    variant.spelling_rich ?? {
      version: 2 as const,
      text: variant.spelling,
      annotations: []
    }
  );
}

function formMatchesDialectRules(
  form: WordPosFormsV3["forms"][number],
  rules: DialectRulesV3
) {
  if (rules.spelling_mode === "unified" && rules.phonetic_mode === "unified") {
    return form.regional_variants.mode === "common";
  }
  if (rules.spelling_mode === "distinguish") {
    if (form.regional_variants.mode === "uk_us") return true;
    return (
      form.regional_variants.mode === "uk_us_many" &&
      form.regional_variants.uk.length > 0 &&
      form.regional_variants.us.length > 0 &&
      form.regional_variants.uk.length <= 2000 &&
      form.regional_variants.us.length <= 2000
    );
  }
  if (form.regional_variants.mode !== "uk_us") return false;
  const uk = primaryRegionalVariant(form.regional_variants, "uk");
  const us = primaryRegionalVariant(form.regional_variants, "us");
  return (
    uk.spelling === us.spelling &&
    uk.is_regular === us.is_regular &&
    spellingSpeechDialectEqual(uk.spelling_speech, us.spelling_speech) &&
    spellingAnnotationsEqual(spellingRichValue(uk), spellingRichValue(us))
  );
}

export interface V3PosTabProps {
  sharedCounts?: ReadonlyMap<string, number>;
  onEditContent?: OpenFormContent;
  content: DraftFormsStepContentV3;
  pos: WordPosFormsV3;
  issues: readonly V3DraftValidationIssue[];
  idFactory: V3IdFactory;
  onChange: (next: DraftFormsStepContentV3) => void;
  posCatalog?: PartOfSpeechCatalogItem;
  formTypes?: readonly FormTypeCatalogItem[];
  stableVariantIds?: V3StableVariantIdFactory;
  /** 变化组 id → 词义步里绑定它的词义数。 */
  formGroupBindingCounts?: ReadonlyMap<string, number>;
  renderGroupMeanings?: (group: WordFormGroupV3) => ReactNode;
  onEditGroupMeanings?: (groupId: string) => void;
  editingGroupId?: string;
  onCloseGroupMeanings?: () => void;
}

export function V3PosTab({
  sharedCounts,
  onEditContent,
  content,
  pos,
  issues,
  idFactory,
  onChange,
  posCatalog,
  formTypes,
  stableVariantIds,
  formGroupBindingCounts,
  renderGroupMeanings,
  onEditGroupMeanings,
  editingGroupId,
  onCloseGroupMeanings
}: V3PosTabProps) {
  const [pendingGroupDeletion, setPendingGroupDeletion] = useState<{
    groupId: string;
    formIds: string[];
    changed: boolean;
  }>();
  // 英美规则按组生效，合并冲突也只挂在发起切换的那一组上。
  const [dialectChangeError, setDialectChangeError] = useState<{
    groupId: string;
    message: CreationMessage;
  }>();
  const onlineDraft = useOnlineVoiceDraft();
  const formLabel = useFormTypeLabel();
  const { t, i18n } = useLexiconEditorTranslation();
  const posLabel = posCatalog
    ? localizedCatalogName(posCatalog, i18n.language)
    : partOfSpeechLabel(pos.pos, t);
  const { preference } = useDialectPreference();
  const referenceGuard = useV3ReferenceGuard();
  const canAddGroup =
    !posCatalog ||
    posCatalog.kind === "phrase" ||
    (posCatalog.allowed_form_types?.length ?? 0) > 0;
  const membershipCounts = new Map<string, number>();
  for (const group of pos.form_groups) {
    for (const member of group.members) {
      membershipCounts.set(
        member.form_id,
        (membershipCounts.get(member.form_id) ?? 0) + 1
      );
    }
  }
  // 短语可以建立仅含原形的变化组。没有派生词形的单词仍显示所有已有成员的组。
  const visibleGroups = canAddGroup
    ? pos.form_groups
    : pos.form_groups.filter((group) => group.members.length > 0);
  const applyDialectRules = (groupId: string, rules: DialectRulesV3) => {
    const result = normalizeGroupDialectRules(
      content,
      pos.pos_id,
      groupId,
      rules,
      preference,
      idFactory,
      stableVariantIds
    );
    if (result.ok) {
      setDialectChangeError(undefined);
      onChange(result.value);
    } else if (result.reason === "spelling_marks_merge_required") {
      setDialectChangeError({
        groupId,
        message: creationMessage(
          "creation_british_and_american_spelling_annotations_or_preview_settings_differ_align_the_settings_to"
        )
      });
    } else if (result.reason === "regularity_merge_required") {
      setDialectChangeError({
        groupId,
        message: creationMessage(
          "creation_british_and_american_regular_form_settings_differ_align_them_before_merging_spellings"
        )
      });
    } else if (result.reason === "component_merge_required") {
      setDialectChangeError({
        groupId,
        message: creationMessage(
          "creation_british_and_american_component_word_settings_differ_align_the_settings_to_keep_before_merg"
        )
      });
    } else if (result.reason === "pronunciation_merge_required") {
      setDialectChangeError({
        groupId,
        message: creationMessage(
          "creation_british_and_american_pronunciation_content_differs_align_the_pronunciations_to_keep_before"
        )
      });
    }
  };
  const dialectControl = (group: WordFormGroupV3) => {
    const rules = group.dialect_rules;
    const consistent = group.members.every((member) => {
      const form = pos.forms.find((item) => item.id === member.form_id);
      return !form || formMatchesDialectRules(form, rules);
    });
    // 被引用的变体不再锁开关：引用按「词形 + 方言侧」语义坐标重解析，common ↔ uk_us 切换后
    // 引用自动跟随，不必先解除。计数仍保留（徽标展示「被 N 处引用」），但不阻断编辑。
    // 与引用无关的结构约束（如区分拼写时音标必须区分）继续拦。
    const memberForms = group.members.flatMap((member) => {
      const form = pos.forms.find((item) => item.id === member.form_id);
      return form ? [form] : [];
    });
    // 徽标跟着被锁的选项走：拼写行只有「拆成英美」会被锁（通用变体被引用），
    // 音标行拆、合两个方向都可能被锁，所以按本组全部变体计。
    const memberVariantIds = memberForms.flatMap(variantIdsOf);
    const commonVariantIds = memberForms
      .filter((form) => form.regional_variants.mode === "common")
      .flatMap(variantIdsOf);
    return (
      <>
        <div
          className="v3-pos-dialect-control"
          data-v3-field="dialect_rules"
          data-v3-node-id={group.id}
          tabIndex={-1}
        >
          <div
            className="word-form-rule-row v3-pos-dialect-rule"
            data-v3-field="spelling_mode"
            data-v3-node-id={group.id}
            tabIndex={-1}
          >
            <Typography.Text strong>
              {t("creation_do_british_and_american_spellings_differ")}
            </Typography.Text>
            <Flex align="center" gap={12}>
              <V3ReferenceBadge
                label={t("creation_form_variants_in_this_group")}
                nodeIds={commonVariantIds}
              />
              <Radio.Group
                onChange={(event) =>
                  applyDialectRules(
                    group.id,
                    event.target.value === "distinguish"
                      ? {
                          spelling_mode: "distinguish",
                          phonetic_mode: "distinguish"
                        }
                      : {
                          spelling_mode: "unified",
                          phonetic_mode: "distinguish"
                        }
                  )
                }
                value={rules.spelling_mode}
              >
                <Radio
                  aria-label={t(
                    "creation_british_and_american_spellings_differ"
                  )}
                  value="distinguish"
                >
                  {t("yes")}
                </Radio>
                <Radio
                  aria-label={t(
                    "creation_british_and_american_spellings_are_the_same"
                  )}
                  value="unified"
                >
                  {t("no")}
                </Radio>
              </Radio.Group>
            </Flex>
          </div>
          <div
            className="word-form-rule-row v3-pos-dialect-rule"
            data-v3-field="phonetic_mode"
            data-v3-node-id={group.id}
            tabIndex={-1}
          >
            <Typography.Text strong>
              {t("creation_do_british_and_american_phonetics_differ")}
            </Typography.Text>
            <Flex align="center" gap={12}>
              <V3ReferenceBadge
                label={t("creation_form_variants_in_this_group")}
                nodeIds={memberVariantIds}
              />
              <Radio.Group
                onChange={(event) =>
                  applyDialectRules(group.id, {
                    spelling_mode: rules.spelling_mode,
                    phonetic_mode: event.target.value
                  })
                }
                value={rules.phonetic_mode}
              >
                <Radio
                  aria-label={t(
                    "creation_british_and_american_phonetics_differ"
                  )}
                  value="distinguish"
                >
                  {t("yes")}
                </Radio>
                <V3DisabledReason
                  reason={
                    rules.spelling_mode === "distinguish"
                      ? t(
                          "creation_separate_phonetics_when_british_and_american_spellings_differ"
                        )
                      : undefined
                  }
                >
                  <Radio
                    aria-label={t(
                      "creation_british_and_american_phonetics_are_the_same"
                    )}
                    disabled={rules.spelling_mode === "distinguish"}
                    value="unified"
                  >
                    {t("no")}
                  </Radio>
                </V3DisabledReason>
              </Radio.Group>
            </Flex>
          </div>
        </div>
        {!consistent ? (
          <Alert
            description={t(
              "creation_choose_the_shared_target_each_unique_form_needs_an_explicit_mapping_pronunciations_are_not"
            )}
            showIcon
            title={t(
              "creation_british_and_american_structures_in_this_group_need_alignment"
            )}
            type="warning"
          />
        ) : null}
        {dialectChangeError?.groupId === group.id ? (
          <Alert
            closable
            onClose={() => setDialectChangeError(undefined)}
            showIcon
            title={t("creation_cannot_merge_british_and_american_settings_yet")}
            description={creationMessageText(dialectChangeError.message, t)}
            type="warning"
          />
        ) : null}
      </>
    );
  };

  const addGroup = () => {
    const result = addFormGroup(content, pos.pos_id, idFactory);
    if (result.ok) onChange(result.value);
  };

  const deleteGroup = (groupId: string) => {
    const result = deleteFormGroup(content, pos.pos_id, groupId);
    if (result.ok) {
      onChange(result.value);
      setPendingGroupDeletion(undefined);
      return;
    }
    if (result.reason === "orphan_forms_require_explicit_group_deletion") {
      setPendingGroupDeletion({
        groupId,
        formIds: result.form_ids,
        changed: false
      });
    }
  };

  const confirmGroupDeletion = () => {
    if (!pendingGroupDeletion) return;
    const result = deleteGroupAndOrphanForms(
      content,
      pos.pos_id,
      pendingGroupDeletion.groupId,
      pendingGroupDeletion.formIds
    );
    if (
      !result.ok &&
      result.reason === "orphan_forms_changed_since_confirmation"
    ) {
      setPendingGroupDeletion({
        ...pendingGroupDeletion,
        formIds: result.form_ids,
        changed: true
      });
      return;
    }
    if (!result.ok) return;
    onChange(result.value);
    setPendingGroupDeletion(undefined);
  };

  const moveGroup = (index: number, offset: -1 | 1) => {
    const ordered = pos.form_groups.map((group) => group.id);
    [ordered[index], ordered[index + offset]] = [
      ordered[index + offset]!,
      ordered[index]!
    ];
    onChange(reorderFormGroups(content, pos.pos_id, ordered));
  };

  const deletingGroupRemovesLastForm = (groupId: string) => {
    const group = pos.form_groups.find((item) => item.id === groupId);
    if (!group) return false;
    const removedFormIds = new Set(
      group.members.map((member) => member.form_id)
    );
    const stillReferenced = new Set(
      pos.form_groups
        .filter((item) => item.id !== groupId)
        .flatMap((item) => item.members.map((member) => member.form_id))
    );
    const orphanCount = pos.forms.filter(
      (form) => removedFormIds.has(form.id) && !stillReferenced.has(form.id)
    ).length;
    return pos.forms.length - orphanCount < 1;
  };

  return (
    <Flex
      className="v3-pos-tab word-pos-editor"
      data-pos-id={pos.pos_id}
      data-v3-node-id={pos.pos_id}
      vertical
      gap="middle"
    >
      {pendingGroupDeletion && onlineDraft ? (
        <Modal
          open
          centered
          width={460}
          className="forms-delete-modal"
          title={t("forms_delete_title", {
            group:
              pos.form_groups.findIndex(
                (g) => g.id === pendingGroupDeletion.groupId
              ) + 1
          })}
          onCancel={() => setPendingGroupDeletion(undefined)}
          onOk={confirmGroupDeletion}
          okButtonProps={{ danger: true }}
          okText={t("delete")}
          cancelText={t("batch_cancel")}
        >
          {pendingGroupDeletion.changed && (
            <Alert
              type="warning"
              title={t(
                "creation_the_deletion_impact_has_changed_confirm_again"
              )}
            />
          )}
          <p>{t("forms_delete_impact")}</p>
          <ul>
            {pendingGroupDeletion.formIds.map((id, index) => {
              const form = pos.forms.find((row) => row.id === id);
              const spellings = form
                ? [
                    ...new Set(
                      regionalVariants(form.regional_variants)
                        .map((variant) => variant.spelling.trim())
                        .filter(Boolean)
                    )
                  ]
                : [];
              return (
                <li key={id}>
                  {form
                    ? formLabel(form.form_type)
                    : t("creation_affected_form", { index: index + 1 })}{" "}
                  ·{" "}
                  <span className="tsz-words">
                    {spellings.join(" / ") || t("blank")}
                  </span>
                </li>
              );
            })}
          </ul>
        </Modal>
      ) : pendingGroupDeletion ? (
        <Alert
          // 确认条渲染在组列表上方：从下面的卡片菜单点删除时它落在视口外，
          // 看起来就像点了没反应。挂载时把它带进视野。
          ref={(node) => {
            node?.scrollIntoView?.({ block: "center" });
          }}
          action={
            <Space>
              <Button onClick={() => setPendingGroupDeletion(undefined)}>
                {t("batch_cancel")}
              </Button>
              <Button danger onClick={confirmGroupDeletion}>
                {t("creation_group_delete_count", {
                  count: pendingGroupDeletion.formIds.length
                })}
              </Button>
            </Space>
          }
          description={
            <ul>
              {pendingGroupDeletion.formIds.map((formId, index) => (
                <li key={formId}>
                  {t("creation_affected_form", { index: index + 1 })}
                </li>
              ))}
            </ul>
          }
          showIcon
          title={
            pendingGroupDeletion.changed
              ? t("creation_the_deletion_impact_has_changed_confirm_again")
              : t("creation_deleting_this_form_group_needs_confirmation")
          }
          type="warning"
        />
      ) : null}
      {visibleGroups.length === 0 ? (
        canAddGroup ? (
          <Empty
            description={t(
              "creation_a_draft_can_temporarily_have_no_form_groups"
            )}
          />
        ) : null
      ) : (
        <Space
          className="v3-form-group-list"
          orientation="vertical"
          size="middle"
        >
          {visibleGroups.map((group, index) => (
            <V3FormGroupCard
              boundMeaningCount={formGroupBindingCounts?.get(group.id) ?? 0}
              content={content}
              deleteBlockedByReferences={groupDeleteReferenceCount(
                referenceGuard.index,
                pos,
                group
              )}
              deleteDisabled={deletingGroupRemovesLastForm(group.id)}
              sharedCounts={sharedCounts}
              onEditContent={onEditContent}
              dialectControl={onEditContent ? undefined : dialectControl(group)}
              group={group}
              groupCount={visibleGroups.length}
              groupIndex={index}
              idFactory={idFactory}
              issues={issues}
              key={group.id}
              membershipCounts={membershipCounts}
              onChange={onChange}
              onDelete={() => deleteGroup(group.id)}
              onMove={(offset) => moveGroup(index, offset)}
              meaningScope={renderGroupMeanings?.(group)}
              onEditMeanings={
                onEditGroupMeanings
                  ? () => onEditGroupMeanings(group.id)
                  : undefined
              }
              onCloseMeanings={onCloseGroupMeanings}
              editingMeanings={editingGroupId === group.id}
              pos={pos}
              posCatalog={posCatalog}
              formTypes={formTypes}
            />
          ))}
        </Space>
      )}
      {canAddGroup ? (
        <Button
          aria-label={t("add_pos_group", { pos: posLabel })}
          block
          className="word-form-add-group"
          icon={<PlusIcon />}
          onClick={addGroup}
          size="large"
          type="dashed"
        >
          {t(onlineDraft ? "forms_group" : "add_form_group")}
        </Button>
      ) : null}
    </Flex>
  );
}
