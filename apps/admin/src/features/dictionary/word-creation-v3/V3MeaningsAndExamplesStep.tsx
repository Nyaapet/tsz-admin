import { useEditableLevels } from "@/features/lexicon-next/preA1";
import { localizedCatalogName } from "../part-of-speech/catalog";
import {
  useLexiconEditorTranslation,
  LexiconEditorText
} from "@/features/dictionary/i18n/editor";
import { boundFormGroupIds } from "./meaningsModel";
import {
  DEFINITION_MODE_BY_PARTS,
  definitionLanguageOf,
  definitionStyleOf,
  definitionsStillDefault,
  definitionModeRemovesEnglishSettings,
  meaningNeedsDeleteConfirmation,
  withDefinitionMode,
  type DefinitionLanguageV3,
  type DefinitionModeV3,
  type DefinitionStyleV3
} from "./definitionModel";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { PronunciationPreviewProvider } from "../word-creation/PronunciationPreview";
import {
  CopyIcon,
  Trash2Icon,
  CircleMinusIcon,
  GitMergeIcon,
  PlusIcon
} from "lucide-react";
import {
  EmptyState,
  Alert,
  Badge,
  Button,
  Card,
  Empty,
  Flex,
  Space,
  Tabs,
  Typography
} from "@nyaapet/ui/admin/display";
import { App, Popover, Tooltip } from "@nyaapet/ui/admin/overlays";
import { DEFINITION_TEXT_SELECT_PROPS } from "./definitionTextSelect";
import { Input, Select } from "@nyaapet/ui/admin/forms";
import type {
  Dialect,
  DialectModeV3,
  DraftFormsStepContentV3,
  DraftMeaningsStepContentWritableV3,
  EnglishTextV3,
  GrammarStructureV3,
  PartOfSpeechCatalogResponse,
  StepSaveIntent,
  V3DraftValidationIssue,
  WordDefinitionV3,
  WordEntryKindV3,
  WordMeaningWritableV3
} from "@tsz/types";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { groupRelations } from "./relationGroups";
import { CEFR_OPTIONS } from "../labels";
import { newWordNodeId } from "../word-model/primitives";
import { addPartOfSpeech, deletePartOfSpeech } from "./operations";
import {
  DEFAULT_MEANING_LEVEL,
  defaultDefinitions,
  grammarMergeRequiresChoice,
  mergeGrammarVariants,
  definitionSummary,
  editableEnglishText,
  newDefinition,
  newGrammarStructure,
  replaceRichText,
  spellingModeForPos,
  type RelationDisplaySnapshots
} from "./meaningsModel";
import { partOfSpeechLabel } from "./presentation";
import {
  sortableRowClass,
  sortableTabOffset,
  useSortableRows
} from "./sortableRows";
import { SortableDragHandle } from "./components/SortableDragHandle";
import {
  MeaningEditorShell,
  SortableRows
} from "./components/V3MeaningEditorShell";
import { V3MeaningMetadataFields } from "./components/V3MeaningMetadataFields";
import { V3MeaningGroupsCard } from "./components/V3MeaningGroupsCard";
import { V3RowIndex } from "./components/V3RowIndex";
import { V3StepActions } from "./components/V3StepActions";
import { V3EditorTitle } from "./components/V3EditorTitle";
import { reorderPos } from "./operations";
import "./posTabs.css";
import { v3IssueMessage } from "./presentationErrors";
import { countV3PosMeaningIncomplete } from "./posCompletion";
import { V3GrammarVoiceTextField } from "./components/V3GrammarVoiceTextField";
import { V3RegionalAdoptButton } from "./components/V3RegionalAdoptButton";
import { V3LinkedEnglishTextField } from "./components/V3LinkedEnglishTextField";
import { V3AddBasicPosSelect } from "./components/V3AddBasicPosSelect";
import {
  baseSpellingForPos,
  reachableUsageCount,
  V3PhraseComponentUsagesCard
} from "./components/V3PhraseComponentUsagesCard";
import { V3ReferenceBadge } from "./components/V3ReferenceBadge";
import { V3RelationsGrid } from "./components/V3RelationsGrid";
import {
  MeaningSectionBody,
  MeaningSectionTitle
} from "./components/V3MeaningSection";
import {
  nodesBlockingReferenceCount,
  posNodeIds,
  meaningReferenceCount
} from "./referenceGuard";
import {
  referenceBlockedHint,
  useV3ReferenceGuard
} from "./referenceGuardContext";

export interface V3MeaningsAndExamplesStepProps {
  value: DraftMeaningsStepContentWritableV3;
  onChange: (next: DraftMeaningsStepContentWritableV3) => void;
  onSave?: (
    content: DraftMeaningsStepContentWritableV3,
    intent: StepSaveIntent
  ) => Promise<void>;
  onPrevious?: () => void;
  renderSentenceSection?: (meaningId: string) => ReactNode;
  saving?: boolean;
  canSave?: boolean;
  draftStatus?: string;
  issues?: readonly V3DraftValidationIssue[];
  activePosId?: string;
  wordId?: string;
  forms?: DraftFormsStepContentV3;
  partOfSpeechCatalog?: PartOfSpeechCatalogResponse;
  partOfSpeechCatalogError?: boolean;
  partOfSpeechCatalogPending?: boolean;
  onFormsChange?: (next: DraftFormsStepContentV3) => void;
  onActivePosChange?: (posId: string) => void;
  entryKind?: WordEntryKindV3;
  idFactory?: () => string;
  relationDisplaySnapshots?: RelationDisplaySnapshots;
  /** 后端释义级成分用词能力（capabilities.meaning_component_usages）；关闭时成分区块只读、不发送。 */
  componentUsagesEnabled?: boolean;
  textLinksEnabled?: boolean;
}

function fieldIssue(
  issues: readonly V3DraftValidationIssue[],
  nodeId: string,
  field: string
) {
  return issues.find(
    (issue) => issue.node_id === nodeId && issue.field === field
  );
}

function FieldIssueHelp({ issue }: { issue?: V3DraftValidationIssue }) {
  const { t } = useLexiconEditorTranslation();
  return issue ? (
    <Typography.Text className="word-field-help" type="danger">
      {v3IssueMessage(issue, t)}
    </Typography.Text>
  ) : null;
}

function definitionContentIssue(
  issues: readonly V3DraftValidationIssue[],
  definition: WordDefinitionV3
) {
  if (
    definition.definition_mode === "zh_definition" ||
    definition.definition_mode === "zh_sentence"
  ) {
    return fieldIssue(issues, definition.id, "content");
  }
  for (const row of editableEnglishText(definition.content as EnglishTextV3)) {
    const issue = fieldIssue(issues, row.variant_id, "value");
    if (issue) return issue;
  }
  return undefined;
}

type DraftMutation = (draft: DraftMeaningsStepContentWritableV3) => void;
type MeaningSectionKind =
  "definitions" | "component_usages" | "sentences" | "relations";

const GRAMMAR_DRAG_TYPE = "application/x-tsz-v3-grammar-structure";
const DEFINITION_DRAG_TYPE = "application/x-tsz-v3-definition";
// const POS_DRAG_TYPE = "application/x-tsz-v3-pos";
/** 拖影取整行而不是把手上那颗小图标；与提取前硬编码的选择器一致。 */
const SORTABLE_ROW_SELECTOR =
  ".word-meaning-group-item, .word-grammar-row, .word-definition-row, .word-sentence-row";

const GRAMMAR_PLACEHOLDER: Record<
  Dialect,
  "grammar_placeholder_common" | "grammar_placeholder_us"
> = {
  common: "grammar_placeholder_common",
  uk: "grammar_placeholder_common",
  us: "grammar_placeholder_us"
};

function GrammarStructuresCard({
  wordId,
  forms,
  meanings,
  pos,
  posIndex,
  spellingMode,
  change,
  idFactory
}: {
  wordId?: string;
  forms?: DraftFormsStepContentV3;
  meanings: DraftMeaningsStepContentWritableV3;
  pos: DraftMeaningsStepContentWritableV3["pos"][number];
  posIndex: number;
  spellingMode: DialectModeV3;
  change: (mutation: DraftMutation) => void;
  idFactory: () => string;
}) {
  const { t } = useLexiconEditorTranslation();
  const { modal } = App.useApp();
  const [mergingGrammar, setMergingGrammar] = useState<{
    id: string;
    side?: "uk" | "us";
  }>();
  const firstChoice = useRef<HTMLButtonElement>(null);
  const mergeTrigger = useRef<HTMLButtonElement | null>(null);
  const mergingGrammarId = mergingGrammar?.id;
  useEffect(() => {
    if (mergingGrammarId) firstChoice.current?.focus();
    else mergeTrigger.current?.focus();
  }, [mergingGrammarId]);
  const removeStructure = (structureId: string) =>
    change((draft) => {
      const target = draft.pos[posIndex]!;
      if (target.grammar_structures.length <= 1) return;
      const index = target.grammar_structures.findIndex(
        (structure) => structure.id === structureId
      );
      if (index < 0) return;
      target.grammar_structures.splice(index, 1);
      for (const meaning of target.meanings) {
        for (const definition of meaning.definitions) {
          if (definition.grammar_structure_id === structureId) {
            delete definition.grammar_structure_id;
          }
        }
      }
    });
  const sorting = useSortableRows({
    getKey: (row) => row.id,
    items: pos.grammar_structures,
    scopeId: pos.pos_id,
    dragType: GRAMMAR_DRAG_TYPE,
    onChange: (next) =>
      change((draft) => {
        draft.pos[posIndex]!.grammar_structures = next;
      })
  });
  return (
    <Card className="word-grammar-card" size="small" title={t("grammar")}>
      {pos.grammar_structures.length === 0 ? (
        <EmptyState description={t("no_grammar")} />
      ) : (
        <Flex vertical gap={0}>
          {pos.grammar_structures.map((structure, structureIndex) => {
            const canMerge =
              spellingMode === "unified" &&
              grammarMergeRequiresChoice(structure);
            const merging = canMerge && mergingGrammar?.id === structure.id;
            return (
              <div
                className={sortableRowClass(
                  "word-table-row word-grammar-row",
                  sorting,
                  structureIndex
                )}
                data-v3-field="variants"
                data-v3-node-id={structure.id}
                key={structure.id}
                onDragLeave={sorting.handleDragLeave}
                onDragOver={(event) =>
                  sorting.handleDragOver(event, structureIndex)
                }
                onDrop={(event) => sorting.handleDrop(event, structureIndex)}
                tabIndex={-1}
              >
                <span className="word-sort-leading">
                  <SortableDragHandle
                    dragImageSelector={SORTABLE_ROW_SELECTOR}
                    index={structureIndex}
                    label={t("drag_grammar", { index: structureIndex + 1 })}
                    singleItemTitle={t("two_grammar_required")}
                    sorting={sorting}
                  />
                  <V3RowIndex index={structureIndex} />
                </span>
                <div
                  className={`word-grammar-variants${canMerge ? " word-grammar-can-merge" : ""}`}
                >
                  {canMerge && (
                    <Flex
                      className="word-grammar-merge-actions"
                      align="center"
                      gap="small"
                      wrap
                    >
                      <Button
                        size="small"
                        icon={<GitMergeIcon />}
                        aria-label={t(
                          merging ? "cancel_grammar_merge" : "merge_grammar",
                          { index: structureIndex + 1 }
                        )}
                        onClick={(event) => {
                          if (merging) setMergingGrammar(undefined);
                          else {
                            mergeTrigger.current = event.currentTarget;
                            setMergingGrammar({ id: structure.id });
                          }
                        }}
                      >
                        {t(
                          merging
                            ? "cancel_unification"
                            : "merge_grammar_content"
                        )}
                      </Button>
                      {merging && (
                        <Typography.Text type="secondary">
                          {t("merge_grammar_help")}
                        </Typography.Text>
                      )}
                    </Flex>
                  )}
                  {structure.variants.map((variant, variantIndex) => (
                    <div
                      className={
                        variant.dialect === "common"
                          ? "word-grammar-panel"
                          : `word-grammar-panel word-grammar-panel-${variant.dialect}`
                      }
                      data-v3-node-id={variant.id}
                      data-merge-selected={
                        merging && mergingGrammar?.side === variant.dialect
                          ? true
                          : undefined
                      }
                      key={variant.id}
                    >
                      {merging && variant.dialect !== "common" && (
                        <Flex
                          className="word-grammar-merge-header"
                          justify="space-between"
                          align="center"
                          gap="small"
                        >
                          <Typography.Text strong>
                            {t(
                              variant.dialect === "uk"
                                ? "british_short"
                                : "american_short"
                            )}
                          </Typography.Text>
                          <V3RegionalAdoptButton
                            ref={
                              variant.dialect === "uk" ? firstChoice : undefined
                            }
                            side={variant.dialect}
                            selected={mergingGrammar?.side === variant.dialect}
                            onSelect={() =>
                              setMergingGrammar({
                                id: structure.id,
                                side: variant.dialect as "uk" | "us"
                              })
                            }
                          />
                        </Flex>
                      )}
                      <V3GrammarVoiceTextField
                        wordId={wordId}
                        forms={forms}
                        meanings={meanings}
                        textLinks={variant.form_links}
                        dialect={variant.dialect}
                        ariaLabel={t("grammar_content", {
                          index: structureIndex + 1,
                          dialect: t(
                            variant.dialect === "uk"
                              ? "dialect_uk"
                              : variant.dialect === "us"
                                ? "dialect_us"
                                : "common"
                          )
                        })}
                        editorTitle={
                          <V3EditorTitle
                            index={structureIndex}
                            title={t("grammar")}
                            details={t(
                              variant.dialect === "uk"
                                ? "dialect_uk"
                                : variant.dialect === "us"
                                  ? "dialect_us"
                                  : "common"
                            )}
                          />
                        }
                        field="content"
                        nodeId={variant.id}
                        onAssociationsChange={(links) =>
                          change((draft) => {
                            draft.pos[posIndex]!.grammar_structures[
                              structureIndex
                            ]!.variants[variantIndex]!.form_links = links;
                          })
                        }
                        onChange={(next, links) =>
                          change((draft) => {
                            const target =
                              draft.pos[posIndex]!.grammar_structures[
                                structureIndex
                              ]!.variants[variantIndex]!;
                            target.content = next;
                            target.form_links = links ?? [];
                          })
                        }
                        onCommit={(result) =>
                          change((draft) => {
                            const target =
                              draft.pos[posIndex]!.grammar_structures[
                                structureIndex
                              ]!.variants[variantIndex]!;
                            target.content = result.value;
                            target.form_links = result.textLinks ?? [];
                            target.voice_profile = result.voiceProfile;
                            target.audio_assets = result.audioAssets;
                          })
                        }
                        onVoiceProfileChange={(next) =>
                          change((draft) => {
                            const target =
                              draft.pos[posIndex]!.grammar_structures[
                                structureIndex
                              ]!.variants[variantIndex]!;
                            target.voice_profile = next;
                          })
                        }
                        onAudioAssetsChange={(next) =>
                          change((draft) => {
                            const target =
                              draft.pos[posIndex]!.grammar_structures[
                                structureIndex
                              ]!.variants[variantIndex]!;
                            target.audio_assets = next;
                          })
                        }
                        audioAssets={variant.audio_assets}
                        placeholder={t(GRAMMAR_PLACEHOLDER[variant.dialect])}
                        value={variant.content}
                        voiceProfile={variant.voice_profile}
                      />
                    </div>
                  ))}
                  {merging && (
                    <Flex
                      className="word-grammar-merge-actions"
                      justify="flex-end"
                    >
                      <Button
                        type="primary"
                        disabled={!mergingGrammar?.side}
                        onClick={() => {
                          const side = mergingGrammar?.side;
                          if (!side) return;
                          change((draft) => {
                            const structures =
                              draft.pos[posIndex]!.grammar_structures;
                            const index = structures.findIndex(
                              (row) => row.id === structure.id
                            );
                            if (index >= 0)
                              structures[index] = mergeGrammarVariants(
                                structures[index]!,
                                side,
                                idFactory
                              );
                          });
                          setMergingGrammar(undefined);
                        }}
                      >
                        {t(
                          mergingGrammar?.side === "uk"
                            ? "use_british_grammar"
                            : mergingGrammar?.side === "us"
                              ? "use_american_grammar"
                              : "confirm_selection"
                        )}
                      </Button>
                    </Flex>
                  )}
                </div>
                <Space
                  className="word-sort-actions"
                  orientation="horizontal"
                  size={8}
                >
                  <Button
                    aria-label={t("delete_grammar", {
                      index: structureIndex + 1
                    })}
                    danger
                    disabled={pos.grammar_structures.length <= 1 || undefined}
                    title={
                      pos.grammar_structures.length <= 1
                        ? t("one_grammar_required")
                        : undefined
                    }
                    icon={<Trash2Icon />}
                    onClick={() => {
                      if (
                        structure.variants.some(
                          (variant) => variant.form_links?.length
                        )
                      ) {
                        modal.confirm({
                          title: (
                            <LexiconEditorText message="delete_grammar_title" />
                          ),
                          content: (
                            <LexiconEditorText message="delete_grammar_help" />
                          ),
                          okText: <LexiconEditorText message="delete" />,
                          cancelText: <LexiconEditorText message="cancel" />,
                          okButtonProps: { danger: true },
                          autoFocusButton: "cancel",
                          onOk: () => removeStructure(structure.id)
                        });
                      } else {
                        removeStructure(structure.id);
                      }
                    }}
                    size="small"
                    type="text"
                  />
                </Space>
              </div>
            );
          })}
        </Flex>
      )}
      <Button
        block
        className="word-section-add-button"
        icon={<PlusIcon aria-hidden />}
        onClick={() =>
          change((draft) => {
            draft.pos[posIndex]!.grammar_structures.push(
              newGrammarStructure(idFactory, spellingMode)
            );
          })
        }
        type="dashed"
      >
        {t("add_grammar")}
      </Button>
    </Card>
  );
}

function newMeaning(
  idFactory: () => string,
  meaningGroupId?: string
): WordMeaningWritableV3 {
  // 新词义先按默认等级铺好该等级的释义语句行；之后改等级，只要这些行还都空着就跟着换。
  const level = DEFAULT_MEANING_LEVEL;
  return {
    id: idFactory(),
    sub_pos: "",
    level,
    ...(meaningGroupId ? { meaning_group_id: meaningGroupId } : {}),
    frequency: "0",
    depends_on_context: false,
    definitions: defaultDefinitions(level, idFactory),
    sentences: [],
    relations: []
  };
}

const GRAMMAR_STRUCTURE_PREVIEW_LIMIT = 24;

function grammarStructureText(
  structure: GrammarStructureV3
): string | undefined {
  return structure.variants
    .map((variant) => variant.content.text.trim())
    .find((value) => value.length > 0);
}

// ①-⑳ 都在 BMP 内，按 UTF-16 单元取用是安全的；超出 20 条回退成普通序号。
const CIRCLED_NUMBERS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

function circledIndex(index: number): string {
  return index < CIRCLED_NUMBERS.length
    ? CIRCLED_NUMBERS[index]!
    : `${index + 1}.`;
}

/**
 * 下拉里的语法结构要能被认出来：序号对齐上方「语法结构」卡片的编号，
 * 后面跟内容预览，多条时才分得清哪条是哪条。
 */
function grammarStructureOptionLabel(
  structure: GrammarStructureV3,
  index: number
): string {
  const text = grammarStructureText(structure) ?? "";
  // 按码点截断，和 replaceRichText 的计数口径一致，别把代理对劈开。
  const codepoints = [...text];
  const preview =
    codepoints.length > GRAMMAR_STRUCTURE_PREVIEW_LIMIT
      ? `${codepoints.slice(0, GRAMMAR_STRUCTURE_PREVIEW_LIMIT).join("")}…`
      : text;
  return `${circledIndex(index)} ${preview}`;
}

// 只生成展示副本：重定位颜色标注，仅保留 trim 和 24 码点截断内的完整连读；省略号不带标注。
function grammarStructurePreview(structure: GrammarStructureV3, index: number) {
  const content = structure.variants.find((variant) =>
    variant.content.text.trim()
  )?.content;
  if (!content) return `${circledIndex(index)} `;
  const rich = toRichTextV2(content);
  const start = [...rich.text].length - [...rich.text.trimStart()].length;
  const text = [...rich.text.trim()];
  const length = Math.min(text.length, GRAMMAR_STRUCTURE_PREVIEW_LIMIT);
  const annotations = rich.annotations.flatMap((annotation) => {
    // 连读连接两个锚点，不能像颜色区间一样裁剪，否则会凭空改变端点。
    if (
      annotation.type !== "emphasis" &&
      annotation.type !== "highlight" &&
      annotation.type !== "italic" &&
      annotation.type !== "liaison"
    )
      return [];
    if (
      annotation.type === "liaison" &&
      (annotation.start < start || annotation.end > start + length)
    )
      return [];
    const from = Math.max(0, annotation.start - start);
    const to = Math.min(length, annotation.end - start);
    return from < to ? [{ ...annotation, start: from, end: to }] : [];
  });
  return (
    <span className="word-grammar-reference-label">
      <span className="word-grammar-reference-index">
        {circledIndex(index)}{" "}
      </span>
      <span className="word-grammar-reference-text">
        <RichTextReadOnly
          className="word-grammar-reference"
          value={{
            version: 2,
            text: text.slice(0, length).join(""),
            annotations
          }}
          emptyText=""
        />
        {text.length > length ? "…" : ""}
      </span>
    </span>
  );
}

function renderGrammarStructureLabel(
  structures: readonly GrammarStructureV3[],
  id: string,
  fallback: ReactNode
) {
  const index = structures.findIndex((structure) => structure.id === id);
  const structure = structures[index];
  return structure && grammarStructureText(structure)
    ? grammarStructurePreview(structure, index)
    : fallback;
}

/**
 * 没写内容的语法结构不进下拉：新建词性默认就带一条空结构，把它列成可选项
 * 只会让人以为已经有语法结构了。已经被这条定义选中的结构例外——否则选中值
 * 会显示成空白。
 */
function grammarStructureOptions(
  structures: readonly GrammarStructureV3[],
  selectedId: string | undefined
) {
  return structures.flatMap((structure, index) =>
    grammarStructureText(structure) || structure.id === selectedId
      ? [
          {
            label: grammarStructureOptionLabel(structure, index),
            value: structure.id
          }
        ]
      : []
  );
}

const DEFINITION_LANGUAGE_OPTIONS: Array<{
  label: "chinese" | "english";
  value: DefinitionLanguageV3;
}> = [
  { label: "chinese", value: "zh" },
  { label: "english", value: "en" }
];

const DEFINITION_STYLE_OPTIONS: Array<{
  label: "definition_mode" | "sentence_mode";
  value: DefinitionStyleV3;
}> = [
  { label: "definition_mode", value: "definition" },
  { label: "sentence_mode", value: "sentence" }
];

type ModalApi = ReturnType<typeof App.useApp>["modal"];

/** 切到中文会丢掉英文侧的关联与发音设置，先让用户确认；其余切换直接生效。 */
function requestDefinitionMode(
  definition: WordDefinitionV3,
  definitionMode: DefinitionModeV3,
  idFactory: () => string,
  modal: ModalApi,
  commit: (next: WordDefinitionV3) => void
): void {
  const apply = () =>
    commit(withDefinitionMode(definition, definitionMode, idFactory));
  if (definitionModeRemovesEnglishSettings(definition, definitionMode))
    modal.confirm({
      title: <LexiconEditorText message="switch_chinese" />,
      content: <LexiconEditorText message="switch_chinese_help" />,
      okText: <LexiconEditorText message="switch" />,
      cancelText: <LexiconEditorText message="cancel" />,
      onOk: apply
    });
  else apply();
}

function V3MeaningsAndExamplesStepContent({
  value,
  onChange,
  onSave,
  onPrevious,
  renderSentenceSection,
  saving = false,
  canSave = true,
  draftStatus,
  issues = [],
  activePosId,
  wordId,
  forms,
  partOfSpeechCatalog,
  partOfSpeechCatalogError = false,
  partOfSpeechCatalogPending = false,
  onFormsChange,
  onActivePosChange,
  entryKind,
  idFactory = newWordNodeId,
  relationDisplaySnapshots,
  componentUsagesEnabled = false,
  textLinksEnabled = false
}: V3MeaningsAndExamplesStepProps) {
  const editableLevels = useEditableLevels();
  const { t, i18n } = useLexiconEditorTranslation();
  const { modal } = App.useApp();
  // 仅本次新增词义的自动继承值可视为空白；已保存的归属保守地要求确认。
  const inheritedMeaningGroups = useRef(new Map<string, string | undefined>());
  const [expandedMeaningByPos, setExpandedMeaningByPos] = useState<
    Record<string, string | null>
  >(() =>
    Object.fromEntries(
      value.pos
        .filter((pos) => pos.meanings.length > 0)
        .map((pos) => [pos.pos_id, pos.meanings[0]!.id])
    )
  );
  const [collapsedMeaningSections, setCollapsedMeaningSections] = useState<
    Record<string, boolean>
  >({});
  // 语法结构下拉里「同时套用到后面每条」的按钮要自己收起面板：它拦掉了选项的点击，
  // 不走 rc-select 的选中路径，面板不会自动关。同一时刻只可能开一个，存 definition id。
  const [structurePickerFor, setStructurePickerFor] = useState<string | null>(
    null
  );
  // 那颗按钮平时被 CSS 藏起来，隐形时收不到 mouseleave，交给 antd 自己管 hover
  // 会留下关不掉的气泡。改成受控：只认当前这一个键，换一个就把上一个顶掉。
  const [hoveredCopyKey, setHoveredCopyKey] = useState<string | null>(null);
  // 连续点击新增释义、切换语言或方言时，父层的受控值可能还没完成一次渲染。
  // 以最后一次已发出的草稿为基准，避免第二个事件覆盖前一个事件。
  const valueRef = useRef(value);
  const lastPropValueRef = useRef(value);
  if (value !== lastPropValueRef.current) {
    valueRef.current = value;
    lastPropValueRef.current = value;
  }
  // 取反用的是当前**生效**的折叠态而不是 `current[key]`：成分区块在能力关闭时默认
  // 折叠，键尚未写入时 `!current[key]` 恒为 true，第一次点击会是无反馈的空操作。
  const toggleMeaningSection = (
    meaningId: string,
    section: MeaningSectionKind,
    collapsed: boolean
  ) => {
    setCollapsedMeaningSections((current) => ({
      ...current,
      [`${meaningId}:${section}`]: !collapsed
    }));
  };
  const change = (mutation: DraftMutation) => {
    const next = structuredClone(valueRef.current);
    mutation(next);
    valueRef.current = next;
    onChange(next);
  };

  const meaningGroupOptions = value.meaning_groups.flatMap((group) => {
    const label = group.name_zh.trim() || group.name_en.trim();
    return label ? [{ label, value: group.id }] : [];
  });

  const formPosById = new Map(
    (forms?.pos ?? []).map((pos) => [pos.pos_id, pos.pos] as const)
  );
  const catalogByCode = new Map(
    (partOfSpeechCatalog?.items ?? []).map((item) => [item.code, item] as const)
  );
  const visiblePosLabel = (posId: string, index: number) => {
    const code = formPosById.get(posId);
    if (!code) return t("pos_index", { index: index + 1 });
    const item = catalogByCode.get(code);
    return item
      ? localizedCatalogName(item, i18n.language)
      : partOfSpeechLabel(code);
  };

  const save = async (intent: StepSaveIntent) => {
    if (!onSave) return;
    try {
      await onSave(value, intent);
    } catch {
      // T5A owns error classification and retry UI. This controlled editor
      // deliberately keeps the current value untouched on rejection.
    }
  };

  const visiblePosIds = Array.from(
    new Set([
      ...(forms?.pos ?? []).map((pos) => pos.pos_id),
      ...value.pos.map((pos) => pos.pos_id),
      ...(activePosId ? [activePosId] : [])
    ])
  );
  // 两步共用 forms.pos 的顺序；未对齐的词性集合不能回写排序。
  const posOrderMatchesForms =
    Boolean(forms && onFormsChange) &&
    forms!.pos.length === visiblePosIds.length &&
    visiblePosIds.every((posId) =>
      forms!.pos.some((pos) => pos.pos_id === posId)
    );
  const posSorting = useSortableRows({
    getKey: (row) => row,
    items: posOrderMatchesForms ? visiblePosIds : [],
    scopeId: "v3-meanings-pos-tabs",
    dragType: "application/x-tsz-v3-pos",
    onChange: (next) => {
      if (forms && onFormsChange) onFormsChange(reorderPos(forms, next));
    }
  });

  const resolvedActivePosId =
    activePosId && visiblePosIds.includes(activePosId)
      ? activePosId
      : visiblePosIds[0];
  const addBasicPos =
    forms && onFormsChange
      ? (item: PartOfSpeechCatalogResponse["items"][number]) => {
          const result = addPartOfSpeech(forms, item, idFactory);
          if (!result.ok) return;
          const added = result.value.pos.at(-1)!;
          onFormsChange(result.value);
          onActivePosChange?.(added.pos_id);
        }
      : undefined;
  const addBasicPosSelect =
    forms && addBasicPos ? (
      <V3AddBasicPosSelect
        compact={visiblePosIds.length > 0}
        catalog={partOfSpeechCatalog}
        entryKind={entryKind}
        forms={forms}
        isError={partOfSpeechCatalogError}
        isPending={partOfSpeechCatalogPending}
        onAdd={addBasicPos}
      />
    ) : null;
  const referenceGuard = useV3ReferenceGuard();
  const posReferenceCount = (posId: string) => {
    const formPos = forms?.pos.find((pos) => pos.pos_id === posId);
    const meaningIds =
      value.pos
        .find((pos) => pos.pos_id === posId)
        ?.meanings.map((meaning) => meaning.id) ?? [];
    return nodesBlockingReferenceCount(
      referenceGuard.index,
      formPos ? posNodeIds(formPos, meaningIds) : [posId, ...meaningIds]
    );
  };
  const deleteBasicPos = (posId: string) => {
    if (!forms || !onFormsChange || forms.pos.length <= 1) return;
    const formsResult = deletePartOfSpeech(forms, posId);
    if (!formsResult.ok) return;
    onFormsChange(formsResult.value);
    if (activePosId === posId) {
      const nextActivePosId = formsResult.value.pos[0]?.pos_id;
      if (nextActivePosId) onActivePosChange?.(nextActivePosId);
    }
  };

  return (
    <Flex className="v3-meanings-v2" vertical gap="middle">
      <div className="word-step-heading">
        <span className="word-step-number">STEP 03</span>
        <Typography.Title level={2} style={{ margin: 0 }}>
          {t("meanings_title")}
        </Typography.Title>
        <Typography.Paragraph className="word-step-description">
          {t("meanings_help")}
        </Typography.Paragraph>
      </div>

      {issues.length > 0 && (
        <Alert
          description={t("validation_help")}
          showIcon
          title={t("meanings_incomplete")}
          type="warning"
        />
      )}

      {partOfSpeechCatalogError && addBasicPosSelect ? (
        <Alert showIcon title={t("catalog_unavailable")} type="error" />
      ) : null}

      <V3MeaningGroupsCard
        change={(mutation) => change((draft) => mutation(draft.meaning_groups))}
        idFactory={idFactory}
        groups={value.meaning_groups}
        wordId={wordId}
        onDelete={(id) =>
          change((draft) => {
            if (draft.meaning_groups.length <= 1) return;
            draft.meaning_groups = draft.meaning_groups.filter(
              (group) => group.id !== id
            );
            for (const pos of draft.pos)
              for (const meaning of pos.meanings) {
                if (meaning.meaning_group_id === id)
                  delete meaning.meaning_group_id;
              }
          })
        }
      />

      {visiblePosIds.length === 0 ? (
        <Flex vertical gap="small">
          <Flex>{addBasicPosSelect}</Flex>
          <Empty description={t("add_pos_empty")} />
        </Flex>
      ) : (
        <Tabs
          activeKey={resolvedActivePosId}
          className="word-pos-tabs"
          tabBarExtraContent={undefined}
          items={visiblePosIds.map((posId, displayPosIndex) => {
            const posIndex = value.pos.findIndex((pos) => pos.pos_id === posId);
            const pos = value.pos[posIndex];
            return {
              key: posId,
              label: (
                <span
                  className={sortableRowClass(
                    "word-pos-tab-handle",
                    posSorting,
                    displayPosIndex
                  )}
                  data-pos-id={posId}
                  onDragLeave={posSorting.handleDragLeave}
                  onDragOver={(event) =>
                    posSorting.handleDragOver(event, displayPosIndex)
                  }
                  onDrop={(event) =>
                    posSorting.handleDrop(event, displayPosIndex)
                  }
                >
                  <span
                    className="word-pos-tab-content"
                    style={{
                      transform: `translateX(${sortableTabOffset(posSorting, displayPosIndex)}px)`
                    }}
                  >
                    <SortableDragHandle
                      dragImageSelector=".word-pos-tab-handle"
                      index={displayPosIndex}
                      label={t("drag_item", {
                        label: visiblePosLabel(posId, displayPosIndex)
                      })}
                      singleItemTitle={t("two_pos_required")}
                      sorting={posSorting}
                    />
                    <span className="word-pos-tab-label">
                      <strong>{visiblePosLabel(posId, displayPosIndex)}</strong>
                      {pos ? (
                        <Badge
                          count={countV3PosMeaningIncomplete(
                            pos,
                            value,
                            catalogByCode.get(formPosById.get(posId) ?? "")
                              ?.sub_pos_required ?? true
                          )}
                          size="small"
                          title={t("pos_issues")}
                        />
                      ) : null}
                    </span>
                    <span
                      className="word-pos-tab-actions"
                      onClick={(event) => event.stopPropagation()}
                      onMouseDown={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      {addBasicPosSelect}
                      {forms &&
                      forms.pos.length > 1 &&
                      forms.pos.some((formPos) => formPos.pos_id === posId) &&
                      onFormsChange ? (
                        <Tooltip
                          title={
                            posReferenceCount(posId) > 0
                              ? referenceBlockedHint(
                                  posReferenceCount(posId),
                                  t
                                )
                              : undefined
                          }
                        >
                          <Button
                            aria-label={t("delete_item", {
                              label: visiblePosLabel(posId, displayPosIndex)
                            })}
                            danger
                            icon={<CircleMinusIcon />}
                            onClick={(event) => {
                              event.stopPropagation();
                              modal.confirm({
                                title: (
                                  <LexiconEditorText
                                    message="delete_pos_title"
                                    params={{
                                      label: visiblePosLabel(
                                        posId,
                                        displayPosIndex
                                      )
                                    }}
                                  />
                                ),
                                content: (
                                  <LexiconEditorText message="remove_pos_help" />
                                ),
                                okText: <LexiconEditorText message="delete" />,
                                okButtonProps: { danger: true },
                                onOk: () => deleteBasicPos(posId)
                              });
                            }}
                            size="small"
                            type="text"
                          />
                        </Tooltip>
                      ) : null}
                    </span>
                  </span>
                </span>
              ),
              children: pos ? (
                <div
                  className="word-pos-editor"
                  data-v3-field="meanings"
                  data-v3-node-id={pos.pos_id}
                  tabIndex={-1}
                >
                  <Flex vertical gap="middle">
                    <GrammarStructuresCard
                      wordId={wordId}
                      forms={forms}
                      meanings={value}
                      change={change}
                      idFactory={idFactory}
                      pos={pos}
                      posIndex={posIndex}
                      spellingMode={spellingModeForPos(forms, pos.pos_id)}
                    />

                    <div
                      className="word-meaning-list"
                      data-v3-field="meanings"
                      data-v3-node-id={pos.pos_id}
                    >
                      <SortableRows
                        items={pos.meanings}
                        scopeId={pos.pos_id}
                        dragType="application/x-tsz-v3-meaning"
                        onChange={(next) =>
                          change((draft) => {
                            draft.pos[posIndex]!.meanings = next;
                          })
                        }
                      >
                        {(meaningSorting) =>
                          pos.meanings.map((meaning, meaningIndex) => {
                            const meaningIssues = issues.filter(
                              (issue) => issue.node_id === meaning.id
                            );
                            const subPosIssue = fieldIssue(
                              meaningIssues,
                              meaning.id,
                              "sub_pos"
                            );
                            const frequencyIssue = fieldIssue(
                              meaningIssues,
                              meaning.id,
                              "frequency"
                            );
                            const formGroupIssue = fieldIssue(
                              meaningIssues,
                              meaning.id,
                              "form_group_id"
                            );
                            const catalogPos = catalogByCode.get(
                              formPosById.get(pos.pos_id) ?? ""
                            );
                            const configuredSubParts =
                              catalogPos?.sub_parts ?? [];
                            const selectedSubPos = configuredSubParts.find(
                              (item) => item.code === meaning.sub_pos
                            );
                            const visibleSubPos = selectedSubPos?.name_zh;
                            const definitionsCollapsed = Boolean(
                              collapsedMeaningSections[
                                `${meaning.id}:definitions`
                              ]
                            );
                            const relationsCollapsed = Boolean(
                              collapsedMeaningSections[
                                `${meaning.id}:relations`
                              ]
                            );
                            // 后端未声明能力时区块整体不可编辑，默认折叠：每条释义都摊开
                            // 一条同样的只读提示加一排点不动的按钮，只会把多维例句挤下去。
                            const componentUsagesCollapsed =
                              collapsedMeaningSections[
                                `${meaning.id}:component_usages`
                              ] ?? !componentUsagesEnabled;
                            const meaningComponentUsages =
                              meaning.component_usages ?? [];
                            const componentSpelling = baseSpellingForPos(
                              forms,
                              pos.pos_id
                            );
                            return (
                              <MeaningEditorShell
                                index={meaningIndex}
                                key={meaning.id}
                                sorting={meaningSorting}
                                expanded={
                                  (expandedMeaningByPos[pos.pos_id] ===
                                  undefined
                                    ? pos.meanings[0]?.id
                                    : expandedMeaningByPos[pos.pos_id]) ===
                                  meaning.id
                                }
                                onExpandedChange={(expanded) =>
                                  setExpandedMeaningByPos((current) => ({
                                    ...current,
                                    [pos.pos_id]: expanded ? meaning.id : null
                                  }))
                                }
                                level={meaning.level}
                                nodeId={meaning.id}
                                canDelete={pos.meanings.length > 1}
                                confirmDelete={meaningNeedsDeleteConfirmation(
                                  meaning,
                                  inheritedMeaningGroups.current.get(meaning.id)
                                )}
                                referenceCount={Math.max(
                                  meaningReferenceCount(
                                    referenceGuard.index,
                                    meaning.id
                                  ),
                                  boundFormGroupIds(meaning).length
                                )}
                                onDelete={() =>
                                  change((draft) => {
                                    if (
                                      draft.pos[posIndex]!.meanings.length <= 1
                                    )
                                      return;
                                    draft.pos[posIndex]!.meanings.splice(
                                      meaningIndex,
                                      1
                                    );
                                  })
                                }
                                subPosLabel={
                                  visibleSubPos
                                    ? [selectedSubPos?.name_en, visibleSubPos]
                                        .filter(Boolean)
                                        .join(" ")
                                    : undefined
                                }
                                summary={definitionSummary(
                                  meaning,
                                  t("empty_definition")
                                )}
                              >
                                <Flex vertical gap="small">
                                  <V3MeaningMetadataFields
                                    meaning={meaning}
                                    index={meaningIndex}
                                    catalogPos={catalogPos}
                                    groupOptions={meaningGroupOptions}
                                    subPosIssue={subPosIssue}
                                    frequencyIssue={frequencyIssue}
                                    onChange={(patch) =>
                                      change((draft) => {
                                        const target =
                                          draft.pos[posIndex]!.meanings[
                                            meaningIndex
                                          ]!;
                                        if (
                                          patch.level !== undefined &&
                                          definitionsStillDefault(
                                            target.definitions,
                                            target.level
                                          )
                                        ) {
                                          target.definitions =
                                            defaultDefinitions(
                                              patch.level,
                                              idFactory
                                            );
                                        }
                                        Object.assign(target, patch);
                                        if (
                                          "frequency" in patch &&
                                          patch.frequency === undefined
                                        )
                                          delete target.frequency;
                                        if (
                                          "meaning_group_id" in patch &&
                                          patch.meaning_group_id === undefined
                                        )
                                          delete target.meaning_group_id;
                                      })
                                    }
                                  >
                                    {formGroupIssue ? (
                                      <div
                                        className="word-meaning-field word-meaning-field-form-group"
                                        data-v3-field="form_group_id"
                                        data-v3-node-id={meaning.id}
                                        tabIndex={-1}
                                      >
                                        <Typography.Text type="secondary">
                                          {t("dedicated_meaning_help")}
                                        </Typography.Text>
                                        <FieldIssueHelp
                                          issue={formGroupIssue}
                                        />
                                      </div>
                                    ) : null}
                                  </V3MeaningMetadataFields>

                                  <section
                                    className={`word-meaning-section${definitionsCollapsed ? " is-collapsed" : ""}`}
                                    data-v3-field="definitions"
                                    data-v3-node-id={meaning.id}
                                  >
                                    <MeaningSectionTitle
                                      collapsed={definitionsCollapsed}
                                      count={meaning.definitions.length}
                                      extra={
                                        <V3ReferenceBadge
                                          label={t("bind")}
                                          nodeIds={[meaning.id]}
                                        />
                                      }
                                      label={t("definitions")}
                                      onToggle={() =>
                                        toggleMeaningSection(
                                          meaning.id,
                                          "definitions",
                                          definitionsCollapsed
                                        )
                                      }
                                      unit={t("definition_count_unit", {
                                        count: meaning.definitions.length
                                      })}
                                    />
                                    <MeaningSectionBody
                                      collapsed={definitionsCollapsed}
                                    >
                                      <>
                                        {meaning.definitions.length > 0 ? (
                                          <div className="word-list-header word-definition-list-header">
                                            <span aria-hidden="true" />
                                            <span>
                                              {t("definition_sentence")}
                                            </span>
                                            <span>{t("grammar")}</span>
                                            <span aria-hidden="true" />
                                          </div>
                                        ) : null}
                                        <SortableRows
                                          dragType={DEFINITION_DRAG_TYPE}
                                          items={meaning.definitions}
                                          onChange={(next) =>
                                            change((draft) => {
                                              draft.pos[posIndex]!.meanings[
                                                meaningIndex
                                              ]!.definitions = next;
                                            })
                                          }
                                          scopeId={meaning.id}
                                        >
                                          {(definitionSorting) =>
                                            meaning.definitions.map(
                                              (definition, definitionIndex) => (
                                                <div
                                                  className={sortableRowClass(
                                                    "word-table-row word-definition-row",
                                                    definitionSorting,
                                                    definitionIndex
                                                  )}
                                                  data-v3-node-id={
                                                    definition.id
                                                  }
                                                  key={definition.id}
                                                  onDragLeave={
                                                    definitionSorting.handleDragLeave
                                                  }
                                                  onDragOver={(event) =>
                                                    definitionSorting.handleDragOver(
                                                      event,
                                                      definitionIndex
                                                    )
                                                  }
                                                  onDrop={(event) =>
                                                    definitionSorting.handleDrop(
                                                      event,
                                                      definitionIndex
                                                    )
                                                  }
                                                >
                                                  <div className="word-definition-meta">
                                                    <span className="word-number-cell word-sort-leading">
                                                      <SortableDragHandle
                                                        dragImageSelector={
                                                          SORTABLE_ROW_SELECTOR
                                                        }
                                                        index={definitionIndex}
                                                        label={t(
                                                          "drag_definition",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        singleItemTitle={t(
                                                          "two_definitions_required"
                                                        )}
                                                        sorting={
                                                          definitionSorting
                                                        }
                                                      />
                                                      <V3RowIndex
                                                        index={definitionIndex}
                                                      />
                                                    </span>
                                                    <div className="word-definition-options">
                                                      <Select
                                                        {...DEFINITION_TEXT_SELECT_PROPS}
                                                        aria-label={t(
                                                          "definition_level_label",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        data-v3-field="level"
                                                        data-v3-node-id={
                                                          definition.id
                                                        }
                                                        onChange={(
                                                          level: string
                                                        ) =>
                                                          change((draft) => {
                                                            draft.pos[
                                                              posIndex
                                                            ]!.meanings[
                                                              meaningIndex
                                                            ]!.definitions[
                                                              definitionIndex
                                                            ]!.level = level;
                                                          })
                                                        }
                                                        options={CEFR_OPTIONS.filter(
                                                          (o) =>
                                                            editableLevels.includes(
                                                              o.value
                                                            )
                                                        )}
                                                        value={definition.level}
                                                      />
                                                      <Select
                                                        {...DEFINITION_TEXT_SELECT_PROPS}
                                                        aria-label={t(
                                                          "definition_language_label",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        data-v3-field="definition_mode"
                                                        data-v3-node-id={
                                                          definition.id
                                                        }
                                                        onChange={(
                                                          language: DefinitionLanguageV3
                                                        ) =>
                                                          requestDefinitionMode(
                                                            definition,
                                                            DEFINITION_MODE_BY_PARTS[
                                                              language
                                                            ][
                                                              definitionStyleOf(
                                                                definition.definition_mode
                                                              )
                                                            ],
                                                            idFactory,
                                                            modal,
                                                            (next) =>
                                                              change(
                                                                (draft) => {
                                                                  draft.pos[
                                                                    posIndex
                                                                  ]!.meanings[
                                                                    meaningIndex
                                                                  ]!.definitions[
                                                                    definitionIndex
                                                                  ] = next;
                                                                }
                                                              )
                                                          )
                                                        }
                                                        options={DEFINITION_LANGUAGE_OPTIONS.map(
                                                          (option) => ({
                                                            ...option,
                                                            label: t(
                                                              option.label
                                                            )
                                                          })
                                                        )}
                                                        value={definitionLanguageOf(
                                                          definition.definition_mode
                                                        )}
                                                      />
                                                      <Select
                                                        {...DEFINITION_TEXT_SELECT_PROPS}
                                                        aria-label={t(
                                                          "definition_mode_label",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        data-v3-node-id={
                                                          definition.id
                                                        }
                                                        onChange={(
                                                          style: DefinitionStyleV3
                                                        ) =>
                                                          requestDefinitionMode(
                                                            definition,
                                                            DEFINITION_MODE_BY_PARTS[
                                                              definitionLanguageOf(
                                                                definition.definition_mode
                                                              )
                                                            ][style],
                                                            idFactory,
                                                            modal,
                                                            (next) =>
                                                              change(
                                                                (draft) => {
                                                                  draft.pos[
                                                                    posIndex
                                                                  ]!.meanings[
                                                                    meaningIndex
                                                                  ]!.definitions[
                                                                    definitionIndex
                                                                  ] = next;
                                                                }
                                                              )
                                                          )
                                                        }
                                                        options={DEFINITION_STYLE_OPTIONS.map(
                                                          (option) => ({
                                                            ...option,
                                                            label: t(
                                                              option.label
                                                            )
                                                          })
                                                        )}
                                                        value={definitionStyleOf(
                                                          definition.definition_mode
                                                        )}
                                                      />
                                                    </div>
                                                  </div>
                                                  <div className="word-definition-content-cell">
                                                    {definition.definition_mode ===
                                                      "zh_definition" ||
                                                    definition.definition_mode ===
                                                      "zh_sentence" ? (
                                                      <Input.TextArea
                                                        aria-label={t(
                                                          "definition_content_label",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        placeholder={
                                                          definition.definition_mode ===
                                                          "zh_sentence"
                                                            ? t(
                                                                "chinese_sentence_placeholder"
                                                              )
                                                            : t(
                                                                "chinese_definition_placeholder"
                                                              )
                                                        }
                                                        autoSize={{
                                                          maxRows: 6,
                                                          minRows: 1
                                                        }}
                                                        data-v3-field="content"
                                                        data-v3-node-id={
                                                          definition.id
                                                        }
                                                        onChange={(event) =>
                                                          change((draft) => {
                                                            const target =
                                                              draft.pos[
                                                                posIndex
                                                              ]!.meanings[
                                                                meaningIndex
                                                              ]!.definitions[
                                                                definitionIndex
                                                              ]!;
                                                            if (
                                                              target.definition_mode ===
                                                                "zh_definition" ||
                                                              target.definition_mode ===
                                                                "zh_sentence"
                                                            ) {
                                                              target.content =
                                                                replaceRichText(
                                                                  target.content,
                                                                  event.target
                                                                    .value
                                                                );
                                                            }
                                                          })
                                                        }
                                                        status={
                                                          fieldIssue(
                                                            issues,
                                                            definition.id,
                                                            "content"
                                                          )
                                                            ? "error"
                                                            : undefined
                                                        }
                                                        value={
                                                          definition.content
                                                            .text
                                                        }
                                                      />
                                                    ) : (
                                                      <V3LinkedEnglishTextField
                                                        value={
                                                          definition.content as EnglishTextV3
                                                        }
                                                        label={t(
                                                          "definition_index",
                                                          {
                                                            index:
                                                              definitionIndex +
                                                              1
                                                          }
                                                        )}
                                                        suffix={t("content")}
                                                        renderEditorTitle={(
                                                          dialect
                                                        ) => (
                                                          <V3EditorTitle
                                                            index={
                                                              definitionIndex
                                                            }
                                                            title={t(
                                                              "definitions"
                                                            )}
                                                            details={`${definitionStyleOf(definition.definition_mode) === "sentence" ? t("sentence_mode") : t("definition_mode")} · ${t(dialect === "uk" ? "dialect_uk" : dialect === "us" ? "dialect_us" : "common")}`}
                                                          />
                                                        )}
                                                        placeholder={
                                                          definition.definition_mode ===
                                                          "en_sentence"
                                                            ? t(
                                                                "english_sentence_placeholder"
                                                              )
                                                            : t(
                                                                "english_definition_placeholder"
                                                              )
                                                        }
                                                        wordId={wordId}
                                                        forms={forms}
                                                        meanings={value}
                                                        linksEnabled={
                                                          textLinksEnabled
                                                        }
                                                        readOnly={saving}
                                                        onChange={(content) =>
                                                          change((draft) => {
                                                            const target =
                                                              draft.pos[
                                                                posIndex
                                                              ]!.meanings[
                                                                meaningIndex
                                                              ]!.definitions[
                                                                definitionIndex
                                                              ]!;
                                                            if (
                                                              target.definition_mode ===
                                                                "en_definition" ||
                                                              target.definition_mode ===
                                                                "en_sentence"
                                                            )
                                                              target.content =
                                                                content;
                                                          })
                                                        }
                                                      />
                                                    )}
                                                    <FieldIssueHelp
                                                      issue={definitionContentIssue(
                                                        issues,
                                                        definition
                                                      )}
                                                    />
                                                  </div>
                                                  <div className="word-field-with-help">
                                                    <Select
                                                      aria-required="true"
                                                      aria-label={t(
                                                        "definition_grammar_label",
                                                        {
                                                          index:
                                                            definitionIndex + 1
                                                        }
                                                      )}
                                                      className="tsz-words word-grammar-select"
                                                      classNames={{
                                                        popup: {
                                                          root: "word-grammar-dropdown"
                                                        }
                                                      }}
                                                      data-v3-field="grammar_structure_id"
                                                      data-v3-node-id={
                                                        definition.id
                                                      }
                                                      onChange={(
                                                        nextValue: string
                                                      ) =>
                                                        change((draft) => {
                                                          const target =
                                                            draft.pos[posIndex]!
                                                              .meanings[
                                                              meaningIndex
                                                            ]!.definitions[
                                                              definitionIndex
                                                            ]!;
                                                          target.grammar_structure_id =
                                                            nextValue;
                                                        })
                                                      }
                                                      options={[
                                                        ...(definition.grammar_structure_id &&
                                                        !pos.grammar_structures.some(
                                                          (item) =>
                                                            item.id ===
                                                            definition.grammar_structure_id
                                                        )
                                                          ? [
                                                              {
                                                                label:
                                                                  t(
                                                                    "grammar_missing"
                                                                  ),
                                                                value:
                                                                  definition.grammar_structure_id
                                                              }
                                                            ]
                                                          : []),
                                                        ...grammarStructureOptions(
                                                          pos.grammar_structures,
                                                          definition.grammar_structure_id
                                                        )
                                                      ]}
                                                      open={
                                                        structurePickerFor ===
                                                        definition.id
                                                      }
                                                      onOpenChange={(
                                                        open: boolean
                                                      ) => {
                                                        setStructurePickerFor(
                                                          open
                                                            ? definition.id
                                                            : null
                                                        );
                                                        if (!open)
                                                          setHoveredCopyKey(
                                                            null
                                                          );
                                                      }}
                                                      labelRender={({
                                                        value,
                                                        label
                                                      }) =>
                                                        renderGrammarStructureLabel(
                                                          pos.grammar_structures,
                                                          String(value),
                                                          label
                                                        )
                                                      }
                                                      optionRender={(
                                                        option
                                                      ) => {
                                                        // 「未找到的语法结构」那条占位项不给复制按钮：
                                                        // 把一个已失效的 id 套到后面每条，只会把一处
                                                        // 悬空引用扩散成 N 处。
                                                        const known =
                                                          pos.grammar_structures.some(
                                                            (item) =>
                                                              item.id ===
                                                              String(
                                                                option.value
                                                              )
                                                          );
                                                        return (
                                                          <span
                                                            className="word-grammar-option"
                                                            onMouseLeave={() =>
                                                              setHoveredCopyKey(
                                                                null
                                                              )
                                                            }
                                                          >
                                                            <span className="word-grammar-option-label tsz-words">
                                                              {renderGrammarStructureLabel(
                                                                pos.grammar_structures,
                                                                String(
                                                                  option.value
                                                                ),
                                                                option.label
                                                              )}
                                                            </span>
                                                            {known &&
                                                            definitionIndex <
                                                              meaning
                                                                .definitions
                                                                .length -
                                                                1 ? (
                                                              <Popover
                                                                content={t(
                                                                  "apply_following"
                                                                )}
                                                                // 触发点在 Select 浮层里，气泡得压过下拉面板（默认 1050）才不被挡住。
                                                                zIndex={1100}
                                                                classNames={{
                                                                  root: "word-grammar-tip"
                                                                }}
                                                                destroyOnHidden
                                                                open={
                                                                  hoveredCopyKey ===
                                                                  `${definition.id}:${String(option.value)}`
                                                                }
                                                                placement="right"
                                                              >
                                                                <Button
                                                                  aria-label={t(
                                                                    "apply_grammar_following",
                                                                    {
                                                                      label:
                                                                        String(
                                                                          option.label
                                                                        ),
                                                                      index:
                                                                        definitionIndex +
                                                                        1
                                                                    }
                                                                  )}
                                                                  className="word-grammar-option-copy"
                                                                  onMouseEnter={() =>
                                                                    setHoveredCopyKey(
                                                                      `${definition.id}:${String(option.value)}`
                                                                    )
                                                                  }
                                                                  onMouseLeave={() =>
                                                                    setHoveredCopyKey(
                                                                      null
                                                                    )
                                                                  }
                                                                  icon={
                                                                    <CopyIcon />
                                                                  }
                                                                  onClick={(
                                                                    event
                                                                  ) => {
                                                                    // 拦掉选项本身的选中：这里要一次写好本条与后面每条，
                                                                    // 再让 rc-select 触发 onChange 会拿旧快照把它们覆盖回去。
                                                                    event.stopPropagation();
                                                                    const structureId =
                                                                      String(
                                                                        option.value
                                                                      );
                                                                    change(
                                                                      (
                                                                        draft
                                                                      ) => {
                                                                        const definitions =
                                                                          draft
                                                                            .pos[
                                                                            posIndex
                                                                          ]!
                                                                            .meanings[
                                                                            meaningIndex
                                                                          ]!
                                                                            .definitions;
                                                                        for (
                                                                          let index =
                                                                            definitionIndex;
                                                                          index <
                                                                          definitions.length;
                                                                          index += 1
                                                                        )
                                                                          definitions[
                                                                            index
                                                                          ]!.grammar_structure_id =
                                                                            structureId;
                                                                      }
                                                                    );
                                                                    setStructurePickerFor(
                                                                      null
                                                                    );
                                                                    setHoveredCopyKey(
                                                                      null
                                                                    );
                                                                  }}
                                                                  size="small"
                                                                  type="text"
                                                                />
                                                              </Popover>
                                                            ) : null}
                                                          </span>
                                                        );
                                                      }}
                                                      notFoundContent={t(
                                                        "grammar_first"
                                                      )}
                                                      placeholder={t(
                                                        "select_grammar"
                                                      )}
                                                      status={
                                                        fieldIssue(
                                                          issues,
                                                          definition.id,
                                                          "grammar_structure_id"
                                                        )
                                                          ? "error"
                                                          : undefined
                                                      }
                                                      value={
                                                        definition.grammar_structure_id
                                                      }
                                                    />
                                                    <FieldIssueHelp
                                                      issue={fieldIssue(
                                                        issues,
                                                        definition.id,
                                                        "grammar_structure_id"
                                                      )}
                                                    />
                                                  </div>
                                                  <Space
                                                    className="word-sort-actions"
                                                    orientation="horizontal"
                                                  >
                                                    <Button
                                                      aria-label={t(
                                                        "delete_definition",
                                                        {
                                                          index:
                                                            definitionIndex + 1
                                                        }
                                                      )}
                                                      danger
                                                      icon={<Trash2Icon />}
                                                      onClick={() =>
                                                        change((draft) => {
                                                          draft.pos[
                                                            posIndex
                                                          ]!.meanings[
                                                            meaningIndex
                                                          ]!.definitions.splice(
                                                            definitionIndex,
                                                            1
                                                          );
                                                        })
                                                      }
                                                      size="small"
                                                      type="text"
                                                    />
                                                  </Space>
                                                </div>
                                              )
                                            )
                                          }
                                        </SortableRows>
                                        <Button
                                          block
                                          className="word-section-add-button"
                                          icon={<PlusIcon aria-hidden />}
                                          onClick={() =>
                                            change((draft) => {
                                              draft.pos[posIndex]!.meanings[
                                                meaningIndex
                                              ]!.definitions.push(
                                                newDefinition(idFactory)
                                              );
                                            })
                                          }
                                          type="dashed"
                                        >
                                          {t("add_definition")}
                                        </Button>
                                      </>
                                    </MeaningSectionBody>
                                  </section>

                                  {entryKind === "phrase" ? (
                                    <section
                                      className={`word-meaning-section${componentUsagesCollapsed ? " is-collapsed" : ""}`}
                                      data-v3-field="component_usages"
                                      data-v3-node-id={meaning.id}
                                    >
                                      <MeaningSectionTitle
                                        collapsed={componentUsagesCollapsed}
                                        count={reachableUsageCount(
                                          componentSpelling,
                                          meaningComponentUsages
                                        )}
                                        label={t("component_words")}
                                        onToggle={() =>
                                          toggleMeaningSection(
                                            meaning.id,
                                            "component_usages",
                                            componentUsagesCollapsed
                                          )
                                        }
                                        unit={t("definition_count_unit", {
                                          count: reachableUsageCount(
                                            componentSpelling,
                                            meaningComponentUsages
                                          )
                                        })}
                                      />
                                      <MeaningSectionBody
                                        collapsed={componentUsagesCollapsed}
                                      >
                                        <V3PhraseComponentUsagesCard
                                          idFactory={idFactory}
                                          onUsagesChange={(next) =>
                                            change((draft) => {
                                              draft.pos[posIndex]!.meanings[
                                                meaningIndex
                                              ]!.component_usages = next;
                                            })
                                          }
                                          meaningComponentUsagesEnabled={
                                            componentUsagesEnabled
                                          }
                                          spelling={componentSpelling}
                                          usages={meaningComponentUsages}
                                          wordId={wordId}
                                        />
                                      </MeaningSectionBody>
                                    </section>
                                  ) : null}

                                  {renderSentenceSection?.(meaning.id)}

                                  <section
                                    className={`word-meaning-section${relationsCollapsed ? " is-collapsed" : ""}`}
                                  >
                                    <MeaningSectionTitle
                                      collapsed={relationsCollapsed}
                                      count={
                                        groupRelations(meaning.relations).length
                                      }
                                      label={t("related_words")}
                                      onToggle={() =>
                                        toggleMeaningSection(
                                          meaning.id,
                                          "relations",
                                          relationsCollapsed
                                        )
                                      }
                                      unit={t("item_count_unit", {
                                        count: groupRelations(meaning.relations)
                                          .length
                                      })}
                                    />
                                    <MeaningSectionBody
                                      collapsed={relationsCollapsed}
                                    >
                                      <V3RelationsGrid
                                        change={change}
                                        currentWordId={wordId}
                                        idFactory={idFactory}
                                        posIndex={posIndex}
                                        meaning={meaning}
                                        meaningIndex={meaningIndex}
                                        relationDisplaySnapshots={
                                          relationDisplaySnapshots
                                        }
                                      />
                                    </MeaningSectionBody>
                                  </section>
                                </Flex>
                              </MeaningEditorShell>
                            );
                          })
                        }
                      </SortableRows>
                      <Button
                        block
                        className="word-section-add-button"
                        icon={<PlusIcon aria-hidden />}
                        onClick={() =>
                          change((draft) => {
                            const posDraft = draft.pos[posIndex]!;
                            const inheritedGroupId =
                              [...posDraft.meanings]
                                .reverse()
                                .find((meaning) => meaning.meaning_group_id)
                                ?.meaning_group_id ??
                              draft.meaning_groups[0]?.id;
                            const addedMeaning = newMeaning(
                              idFactory,
                              inheritedGroupId
                            );
                            inheritedMeaningGroups.current.set(
                              addedMeaning.id,
                              inheritedGroupId
                            );
                            posDraft.meanings.push(addedMeaning);
                          })
                        }
                        size="large"
                        type="dashed"
                      >
                        {t("add_meaning")}
                      </Button>
                    </div>
                  </Flex>
                </div>
              ) : null
            };
          })}
          onChange={onActivePosChange}
        />
      )}

      {onSave && (
        <V3StepActions status={draftStatus}>
          {onPrevious ? (
            <Button type="text" disabled={saving} onClick={onPrevious}>
              {t("previous")}
            </Button>
          ) : null}
          <Button
            loading={saving}
            disabled={saving || !canSave}
            onClick={() => void save("save")}
          >
            {t("save_draft")}
          </Button>
          <Button
            disabled={saving}
            loading={saving}
            onClick={() => void save("complete")}
            type="primary"
          >
            {t("complete_preview")}
          </Button>
        </V3StepActions>
      )}
    </Flex>
  );
}

export function V3MeaningsAndExamplesStep(
  props: V3MeaningsAndExamplesStepProps
) {
  return (
    <PronunciationPreviewProvider>
      <V3MeaningsAndExamplesStepContent {...props} />
    </PronunciationPreviewProvider>
  );
}
