import { useAdminDisabled } from "@tsz/ui/admin/context";
import { useLexiconEditorTranslation } from "../../i18n/editor";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  InfoIcon,
  PlusIcon,
  SearchIcon,
  Volume2Icon
} from "lucide-react";
import { AutoComplete, Input, InputNumber, Select } from "@tsz/ui/admin/forms";
import {
  Button,
  Card,
  EmptyState,
  Flex,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Tooltip } from "@tsz/ui/admin/overlays";
import type {
  DraftMeaningsStepContentWritableV3,
  NextWordRelation,
  WordRelationWritableV3,
  WordSenseWritableV3
} from "@tsz/types";
import { useRef, useState, type ReactNode } from "react";
import {
  useRelatedSuggestions,
  useRelatedWordSenses,
  type RelatedSuggestionsSource,
  type RelatedWordChoice
} from "../../relatedSuggestions";
import { validateEntryInput } from "../../word-creation/entryClassification";
import type { RelationDisplaySnapshots } from "../meaningsModel";
import {
  RELATION_TYPES,
  relationLabel,
  relationMetricLabel,
  type RelationType
} from "../presentation";
import {
  groupRelations,
  replaceRelationGroup,
  selectDerivativeSenses
} from "../relationGroups";
import { sortableRowClass } from "../sortableRows";
import { SortableDragHandle } from "./SortableDragHandle";
import { RelationSortScope, RelationDeleteButton } from "./V3RelationSorting";
import { SenseSectionBody } from "./V3SenseSection";

type DraftMutation = (draft: DraftMeaningsStepContentWritableV3) => void;

/** 未保存选择优先用搜索结果，已绑定关系回显服务端快照。 */
function relationDisplayHeadword(
  relation: WordRelationWritableV3,
  known: RelatedWordChoice | undefined,
  snapshot: RelationDisplaySnapshots[string] | undefined
): string {
  return (
    (relation.target_word_id ? known?.headword : undefined) ??
    (relation.target_word_id ? snapshot?.headword : undefined) ??
    relation.pending_target_headword ??
    ""
  );
}

function newRelation(
  idFactory: () => string,
  relation: RelationType = "synonym"
): WordRelationWritableV3 {
  return {
    id: idFactory(),
    relation,
    score: "0"
  };
}

export function V3RelationsGrid({
  sense,
  posIndex,
  senseIndex,
  change,
  idFactory,
  currentWordId,
  relationDisplaySnapshots,
  relatedSource,
  contrastSource,
  renderEmpty,
  includeContrasts = false
}: {
  sense: WordSenseWritableV3;
  posIndex: number;
  senseIndex: number;
  change: (mutation: DraftMutation) => void;
  idFactory: () => string;
  /** 当前词条自身；关联词不能指向自己，候选里要排除掉。新建词条时为 undefined。 */
  currentWordId?: string;
  relationDisplaySnapshots?: RelationDisplaySnapshots;
  relatedSource?: RelatedSuggestionsSource;
  contrastSource?: RelatedSuggestionsSource;
  renderEmpty?: (type: RelationType) => ReactNode;
  includeContrasts?: boolean;
}) {
  const { t } = useLexiconEditorTranslation();
  const disabled = useAdminDisabled();
  const [collapsed, setCollapsed] = useState<Record<RelationType, boolean>>({
    synonym: false,
    antonym: false,
    derivative: false,
    contrast: false
  });
  const [searching, setSearching] = useState<{
    relationId: string;
    query: string;
  }>();
  const [knownWords, setKnownWords] = useState<
    Record<string, RelatedWordChoice>
  >({});
  const knownWordFor = (relation: WordRelationWritableV3) =>
    knownWords[relation.id] ??
    Object.entries(knownWords).find(
      ([id, word]) =>
        word.word_id === relation.target_word_id &&
        sense.relations.find((row) => row.id === id)?.relation ===
          relation.relation
    )?.[1];
  const relationRowKeys = useRef(new Map<string, string>());
  const [senseSearch, setSenseSearch] = useState<{
    wordId: string;
    relationType: RelationType;
    publicationId?: string;
  }>();
  const preparedSearch = validateEntryInput(searching?.query ?? "");
  const searchType = sense.relations.find(
    (row) => row.id === searching?.relationId
  )?.relation;
  const relatedSearch = useRelatedSuggestions(
    preparedSearch.normalized,
    Boolean(searching?.query.trim()) && !preparedSearch.issue,
    currentWordId,
    searchType === "contrast" ? contrastSource : relatedSource
  );
  const searchWords = relatedSearch.words.filter(
    (word) => word.word_id !== currentWordId
  );
  const relatedSenses = useRelatedWordSenses(
    senseSearch?.wordId,
    senseSearch?.publicationId,
    senseSearch?.relationType === "contrast" ? contrastSource : relatedSource
  );
  const activeSenses =
    relatedSenses.data && relatedSenses.data.entry_id === senseSearch?.wordId
      ? relatedSenses.data.senses.map((item) => ({
          ...item,
          status: "published" as const
        }))
      : [];
  const searchFailed = relatedSearch.isError;
  const retryRelatedSearch = () => relatedSearch.refetch();
  const relationInputIssue = (relation: WordRelationWritableV3) => {
    const raw =
      searching?.relationId === relation.id
        ? searching.query
        : (relation.pending_target_headword ?? "");
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const prepared = validateEntryInput(trimmed);
    if (prepared.issue) return prepared.issue;
    // 近义词与反义词一个词面只配一条词义。收口只做在了界面上，手敲两行同样的词面
    // 仍然能存下去，要等后端物化才撞名报错，所以这里当场说清楚。只报后出现的那条，
    // 免得两行互相指认。
    if (relation.relation === "derivative") return undefined;
    // 存下来的是归一化词面（内部空白已折叠），只 trim 会让「look  up」漏报。
    const key = prepared.normalized.toLowerCase();
    const position = sense.relations.findIndex(
      (item) => item.id === relation.id
    );
    const duplicated = sense.relations.some(
      (other, index) =>
        index < position &&
        other.relation === relation.relation &&
        !other.target_word_id &&
        other.pending_target_headword?.trim().toLowerCase() === key
    );
    return duplicated
      ? t(
          "panel_this_surface_already_has_a_link_of_this_type_each_surface_can_link_to_one_m"
        )
      : undefined;
  };

  const isUnlinkedText = (relation: WordRelationWritableV3) =>
    !relation.target_word_id &&
    Boolean(relation.pending_target_headword?.trim()) &&
    !relationInputIssue(relation);

  const isSelectedEmptyDraft = (relation: WordRelationWritableV3) =>
    knownWords[relation.id]?.status === "draft" &&
    knownWords[relation.id]?.senses.length === 0;

  /**
   * 已绑定词义的展示文案。顺序与 relationDisplayHeadword 一致：活数据优先、
   * 服务端快照兜底。快照只按 relation.id 存、不带 sense_id，改选目标或词义后
   * 仍是上一次保存的值，放在前面会把旧词义显示到新绑定上。
   */
  const boundGlossText = (relation: WordRelationWritableV3) =>
    (relation.relation === "contrast"
      ? (knownWordFor(relation) ??
        (searching?.relationId === relation.id
          ? searchWords.find((word) => word.word_id === relation.target_word_id)
          : undefined))
      : [
          ...Object.entries(knownWords)
            .filter(([id]) => {
              const row = sense.relations.find((item) => item.id === id);
              return row !== undefined && row.relation !== "contrast";
            })
            .map(([, word]) => word),
          ...(searchType === "contrast" ? [] : searchWords)
        ].find((word) => word.word_id === relation.target_word_id)
    )?.senses.find((item) => item.sense_id === relation.target_sense_id)
      ?.gloss ||
    relationDisplaySnapshots?.[relation.id]?.gloss ||
    t("panel_matched_meaning");

  return (
    <div className="word-relations-grid word-relations-grid-stacked">
      {(includeContrasts
        ? [...RELATION_TYPES, "contrast" as const]
        : RELATION_TYPES
      ).map((relationType) => {
        const metric = relationMetricLabel(relationType, t);
        const relations = groupRelations(
          sense.relations,
          relationRowKeys.current
        )
          .filter((group) => group[0]!.relation === relationType)
          .map((group) => ({ relation: group[0]!, group }));
        return (
          <Card
            className={`word-relation-card word-relation-card-animated${collapsed[relationType] ? " is-collapsed" : ""}`}
            data-relation-type={relationType}
            styles={{ header: { cursor: "pointer" } }}
            onClick={(event) => {
              const header = event.currentTarget.querySelector(
                ":scope > .ui-card-head"
              );
              if (!header?.contains(event.target as Node)) return;
              setCollapsed((current) => ({
                ...current,
                [relationType]: !current[relationType]
              }));
            }}
            extra={
              <Button
                aria-label={t("panel_label", {
                  p0: collapsed[relationType]
                    ? t("panel_expand")
                    : t("panel_collapse"),
                  p1: relationLabel(relationType, t)
                })}
                className="word-relation-collapse"
                icon={
                  collapsed[relationType] ? (
                    <ChevronDownIcon />
                  ) : (
                    <ChevronUpIcon />
                  )
                }
                iconPlacement="end"
                aria-expanded={!collapsed[relationType]}
                onClick={(event) => {
                  event.stopPropagation();
                  setCollapsed((current) => ({
                    ...current,
                    [relationType]: !current[relationType]
                  }));
                }}
                size="small"
                type="text"
              >
                {collapsed[relationType]
                  ? t("panel_expand")
                  : t("panel_collapse")}
              </Button>
            }
            key={relationType}
            size="small"
            title={relationLabel(relationType, t)}
          >
            <SenseSectionBody collapsed={Boolean(collapsed[relationType])}>
              <div style={{ padding: 10 }}>
                {relationType === "contrast" && (
                  <Typography.Text type="secondary">
                    {t("relations_contrast_guidance")}
                  </Typography.Text>
                )}
                {relations.length > 0 && (
                  <RelationSortScope
                    items={disabled ? [] : relations}
                    scopeId={`${sense.id}:${relationType}`}
                    onChange={(next) =>
                      change((draft) => {
                        const target = draft.pos[posIndex]!.senses[senseIndex]!;
                        const ordered = next.flatMap((entry) => entry.group);
                        let index = 0;
                        target.relations = target.relations.map((item) =>
                          item.relation === relationType
                            ? ordered[index++]!
                            : item
                        );
                      })
                    }
                  >
                    {(relationSorting) => (
                      <Flex className="word-relation-list" vertical>
                        <div className="word-relation-column-heads">
                          <span />
                          <span>{metric}</span>
                          <span>{relationLabel(relationType, t)}</span>
                          <span>{t("panel_match_meaning")}</span>
                          <span />
                        </div>
                        {relations.map(({ relation, group }, relationIndex) => (
                          <div
                            className={sortableRowClass(
                              "word-relation-row",
                              relationSorting,
                              relationIndex
                            )}
                            onDragOver={(event) =>
                              relationSorting.handleDragOver(
                                event,
                                relationIndex
                              )
                            }
                            onDragLeave={relationSorting.handleDragLeave}
                            onDrop={(event) =>
                              relationSorting.handleDrop(event, relationIndex)
                            }
                            data-v3-node-id={relation.id}
                            data-relation-metric={metric}
                            key={
                              relationRowKeys.current.get(relation.id) ??
                              relation.id
                            }
                          >
                            <span
                              className="word-relation-drop-line"
                              aria-hidden
                            />
                            <Flex
                              className="word-relation-index"
                              align="center"
                              gap={2}
                            >
                              <SortableDragHandle
                                sorting={relationSorting}
                                index={relationIndex}
                                label={t("panel_drag", {
                                  p0: relationLabel(relationType, t),
                                  p1: relationIndex + 1
                                })}
                                singleItemTitle={t(
                                  "panel_at_least_two_related_entries_are_needed"
                                )}
                                dragImageSelector=".word-relation-row"
                              />
                              <span className="word-grammar-index">
                                {relationIndex + 1}
                              </span>
                            </Flex>
                            <InputNumber
                              aria-label={metric}
                              status={
                                isUnlinkedText(relation) ? "warning" : undefined
                              }
                              data-v3-field="score"
                              data-v3-node-id={relation.id}
                              max={100}
                              min={0}
                              onChange={(score) =>
                                change((draft) => {
                                  for (const item of draft.pos[posIndex]!
                                    .senses[senseIndex]!.relations) {
                                    if (
                                      group.some(
                                        (member) => member.id === item.id
                                      )
                                    )
                                      item.score = String(score ?? 0);
                                  }
                                })
                              }
                              precision={2}
                              size="small"
                              suffix="%"
                              value={Number(relation.score)}
                            />
                            <div
                              className="word-relation-search"
                              data-v3-field="relations"
                            >
                              <AutoComplete
                                className="word-relation-autocomplete"
                                filterOption={false}
                                notFoundContent={
                                  relatedSearch.isFetching
                                    ? t("panel_searching")
                                    : searchFailed
                                      ? t("panel_search_failed_try_again")
                                      : searching?.query
                                        ? t("panel_no_matching_entries")
                                        : null
                                }
                                onFocus={() => {
                                  setSenseSearch(undefined);
                                  if (searching?.relationId === relation.id)
                                    return;
                                  setSearching({
                                    relationId: relation.id,
                                    query: relationDisplayHeadword(
                                      relation,
                                      knownWordFor(relation),
                                      relationDisplaySnapshots?.[relation.id]
                                    )
                                  });
                                }}
                                onSearch={(query) => {
                                  const prepared = validateEntryInput(query);
                                  setSenseSearch(undefined);
                                  setSearching({
                                    relationId: relation.id,
                                    query
                                  });
                                  setKnownWords((current) => {
                                    if (!(relation.id in current))
                                      return current;
                                    const next = { ...current };
                                    delete next[relation.id];
                                    return next;
                                  });
                                  change((draft) => {
                                    const draftSense =
                                      draft.pos[posIndex]!.senses[senseIndex]!;
                                    const keepManualGroup =
                                      !relation.target_word_id &&
                                      group.length > 1;
                                    if (keepManualGroup) {
                                      const rowKey =
                                        relationRowKeys.current.get(
                                          relation.id
                                        ) ?? relation.id;
                                      for (const item of group)
                                        relationRowKeys.current.set(
                                          item.id,
                                          rowKey
                                        );
                                    }
                                    const targets = draftSense.relations.filter(
                                      (item) =>
                                        keepManualGroup
                                          ? group.some(
                                              (member) => member.id === item.id
                                            )
                                          : item.id === relation.id
                                    );
                                    draftSense.relations = replaceRelationGroup(
                                      draftSense.relations,
                                      group,
                                      targets
                                    );
                                    for (const target of targets) {
                                      delete target.target_word_id;
                                      delete target.target_sense_id;
                                      delete (target as NextWordRelation)
                                        .target_publication_id;
                                      if (keepManualGroup)
                                        target.pending_target_headword =
                                          prepared.normalized ?? query.trim();
                                      else if (
                                        !prepared.issue &&
                                        prepared.normalized
                                      )
                                        target.pending_target_headword =
                                          prepared.normalized;
                                      else {
                                        delete target.pending_target_headword;
                                        delete target.pending_target_gloss;
                                      }
                                    }
                                  });
                                }}
                                onSelect={(wordId) => {
                                  const word = searchWords.find(
                                    (candidate) => candidate.word_id === wordId
                                  );
                                  if (!word) return;
                                  if (
                                    (word.senseCount ?? word.senses.length) ===
                                    0
                                  ) {
                                    if (word.status !== "draft") return;
                                    setKnownWords((current) => ({
                                      ...current,
                                      [relation.id]: word
                                    }));
                                    setSearching(undefined);
                                    change((draft) => {
                                      const draftSense =
                                        draft.pos[posIndex]!.senses[
                                          senseIndex
                                        ]!;
                                      draftSense.relations =
                                        replaceRelationGroup(
                                          draftSense.relations,
                                          group,
                                          [
                                            draftSense.relations.find(
                                              (item) => item.id === relation.id
                                            )!
                                          ]
                                        );
                                      const target = draft.pos[
                                        posIndex
                                      ]!.senses[senseIndex]!.relations.find(
                                        (item) => item.id === relation.id
                                      )!;
                                      delete target.target_word_id;
                                      delete target.target_sense_id;
                                      target.pending_target_headword =
                                        word.matchedHeadword;
                                    });
                                    return;
                                  }
                                  setKnownWords((current) => ({
                                    ...current,
                                    [relation.id]: word
                                  }));
                                  setSearching(undefined);
                                  change((draft) => {
                                    const draftSense =
                                      draft.pos[posIndex]!.senses[senseIndex]!;
                                    draftSense.relations = replaceRelationGroup(
                                      draftSense.relations,
                                      group,
                                      [
                                        draftSense.relations.find(
                                          (item) => item.id === relation.id
                                        )!
                                      ]
                                    );
                                    const target = draft.pos[posIndex]!.senses[
                                      senseIndex
                                    ]!.relations.find(
                                      (item) => item.id === relation.id
                                    )!;
                                    target.target_word_id = word.word_id;
                                    delete target.target_sense_id;
                                    delete (target as NextWordRelation)
                                      .target_publication_id;
                                    delete target.pending_target_headword;
                                    delete target.pending_target_gloss;
                                  });
                                }}
                                options={
                                  searching?.relationId === relation.id
                                    ? searchWords.map((word) => {
                                        const alreadyLinked =
                                          sense.relations.some(
                                            (other) =>
                                              !group.some(
                                                (member) =>
                                                  member.id === other.id
                                              ) &&
                                              other.relation === relationType &&
                                              (other.target_word_id ===
                                                word.word_id ||
                                                knownWords[other.id]
                                                  ?.word_id === word.word_id ||
                                                other.pending_target_headword
                                                  ?.trim()
                                                  .toLowerCase() ===
                                                  word.matchedHeadword
                                                    .trim()
                                                    .toLowerCase())
                                          );
                                        return {
                                          label: (
                                            <Flex align="center" gap={6}>
                                              <span className="tsz-words">
                                                {word.headword}
                                              </span>
                                              {word.preview && (
                                                <Typography.Text
                                                  type="secondary"
                                                  ellipsis
                                                  title={word.preview}
                                                >
                                                  {word.preview}
                                                </Typography.Text>
                                              )}
                                              <Tag
                                                color={
                                                  word.status === "draft"
                                                    ? "orange"
                                                    : "blue"
                                                }
                                              >
                                                {word.status === "draft"
                                                  ? t("panel_draft")
                                                  : t("panel_published")}
                                              </Tag>
                                              {/* 顺序即优先级：先说禁用理由，再说选中后会发生什么。
                                                「已发布且无词义」本身就是禁用理由，最该先说；
                                                「选中仅记文本」不是禁用理由，不能盖住已被关联，
                                                否则灰着的选项还在邀请一个点不动的操作。 */}
                                              {(word.senseCount ??
                                                word.senses.length) === 0 &&
                                              word.status !== "draft" ? (
                                                <Typography.Text type="secondary">
                                                  {t(
                                                    "panel_no_meanings_yet_add_a_meaning_first"
                                                  )}
                                                </Typography.Text>
                                              ) : alreadyLinked ? (
                                                <Typography.Text type="secondary">
                                                  {t(
                                                    "panel_already_linked_by_another_row_of_the_same_type"
                                                  )}
                                                </Typography.Text>
                                              ) : (word.senseCount ??
                                                  word.senses.length) === 0 ? (
                                                <Typography.Text type="secondary">
                                                  {t(
                                                    "panel_no_meanings_yet_selection_stores_text_only"
                                                  )}
                                                </Typography.Text>
                                              ) : null}
                                            </Flex>
                                          ),
                                          value: word.word_id,
                                          disabled:
                                            ((word.senseCount ??
                                              word.senses.length) === 0 &&
                                              word.status !== "draft") ||
                                            alreadyLinked
                                        };
                                      })
                                    : []
                                }
                                popupMatchSelectWidth={260}
                                status={
                                  relationInputIssue(relation)
                                    ? "error"
                                    : isUnlinkedText(relation)
                                      ? "warning"
                                      : undefined
                                }
                                value={
                                  searching?.relationId === relation.id
                                    ? searching.query
                                    : relationDisplayHeadword(
                                        relation,
                                        knownWordFor(relation),
                                        relationDisplaySnapshots?.[relation.id]
                                      ) ||
                                      (relation.target_word_id
                                        ? t("panel_related_entry_selected")
                                        : "")
                                }
                              >
                                <Input
                                  aria-label={t("panel_target_entry", {
                                    p0: relationLabel(relationType, t)
                                  })}
                                  className="word-relation-target tsz-words"
                                  prefix={
                                    relation.target_word_id ? (
                                      <Volume2Icon />
                                    ) : (
                                      <SearchIcon data-relation-search />
                                    )
                                  }
                                  status={
                                    relationInputIssue(relation)
                                      ? "error"
                                      : isUnlinkedText(relation)
                                        ? "warning"
                                        : undefined
                                  }
                                  suffix={
                                    <>
                                      {searching?.relationId === relation.id &&
                                      searchFailed ? (
                                        <Button
                                          aria-label={t(
                                            "panel_retry_related_entry_search"
                                          )}
                                          onClick={() =>
                                            void retryRelatedSearch()
                                          }
                                          onMouseDown={(event) =>
                                            event.preventDefault()
                                          }
                                          size="small"
                                          type="link"
                                        >
                                          {t("panel_search_failed_try_again_2")}
                                        </Button>
                                      ) : null}
                                      {isUnlinkedText(relation) &&
                                      !isSelectedEmptyDraft(relation) ? (
                                        <Tooltip
                                          title={t("panel_pending", {
                                            p0: relationLabel(relationType, t)
                                          })}
                                        >
                                          <InfoIcon
                                            aria-label={t("panel_pending", {
                                              p0: relationLabel(relationType, t)
                                            })}
                                            className="word-relation-unlinked-icon"
                                            role="note"
                                          />
                                        </Tooltip>
                                      ) : null}
                                    </>
                                  }
                                  placeholder={t(
                                    "panel_search_related_entries"
                                  )}
                                  size="small"
                                />
                              </AutoComplete>
                            </div>
                            {isUnlinkedText(relation) ||
                            (!relation.target_word_id && group.length > 1) ? (
                              <Flex
                                className="word-relation-sense"
                                vertical
                                gap={6}
                              >
                                <RelationSortScope
                                  items={disabled ? [] : group}
                                  scopeId={`${sense.id}:${relation.id}:glosses`}
                                  onChange={(next) => {
                                    const key =
                                      relationRowKeys.current.get(
                                        relation.id
                                      ) ?? relation.id;
                                    for (const item of next)
                                      relationRowKeys.current.set(item.id, key);
                                    change((draft) => {
                                      const target =
                                        draft.pos[posIndex]!.senses[
                                          senseIndex
                                        ]!;
                                      target.relations = replaceRelationGroup(
                                        target.relations,
                                        group,
                                        next
                                      );
                                    });
                                  }}
                                >
                                  {(glossSorting) => (
                                    <Flex
                                      vertical
                                      gap={6}
                                      className={
                                        relationType === "derivative" &&
                                        group.length > 1
                                          ? "word-relation-glosses-connected"
                                          : undefined
                                      }
                                    >
                                      {group.map((member, glossIndex) => (
                                        <Flex
                                          key={member.id}
                                          gap={6}
                                          align="center"
                                          className={sortableRowClass(
                                            "word-relation-gloss-row",
                                            glossSorting,
                                            glossIndex
                                          )}
                                          onDragOver={(event) => {
                                            event.stopPropagation();
                                            glossSorting.handleDragOver(
                                              event,
                                              glossIndex
                                            );
                                          }}
                                          onDragLeave={(event) => {
                                            event.stopPropagation();
                                            glossSorting.handleDragLeave();
                                          }}
                                          onDrop={(event) => {
                                            event.stopPropagation();
                                            glossSorting.handleDrop(
                                              event,
                                              glossIndex
                                            );
                                          }}
                                        >
                                          <span
                                            className="word-relation-drop-line"
                                            aria-hidden
                                          />
                                          {relationType === "derivative" ? (
                                            <SortableDragHandle
                                              sorting={glossSorting}
                                              index={glossIndex}
                                              label={t("panel_drag_meaning", {
                                                p0: relationLabel(
                                                  relationType,
                                                  t
                                                ),
                                                p1: glossIndex + 1
                                              })}
                                              singleItemTitle={t(
                                                "panel_at_least_two_meanings_are_needed"
                                              )}
                                              dragImageSelector=".word-relation-gloss-row"
                                            />
                                          ) : null}
                                          <Input
                                            aria-label={t(
                                              "panel_pending_meaning",
                                              {
                                                p0: relationLabel(
                                                  relationType,
                                                  t
                                                ),
                                                p1:
                                                  group.length > 1
                                                    ? ` ${glossIndex + 1}`
                                                    : ""
                                              }
                                            )}
                                            className="word-relation-sense"
                                            data-v3-field="pending_target_gloss"
                                            data-v3-node-id={member.id}
                                            maxLength={5000}
                                            onChange={(event) =>
                                              change((draft) => {
                                                const target = draft.pos[
                                                  posIndex
                                                ]!.senses[
                                                  senseIndex
                                                ]!.relations.find(
                                                  (item) =>
                                                    item.id === member.id
                                                )!;
                                                if (event.target.value)
                                                  target.pending_target_gloss =
                                                    event.target.value;
                                                else
                                                  delete target.pending_target_gloss;
                                              })
                                            }
                                            placeholder={t(
                                              "panel_enter_a_meaning"
                                            )}
                                            size="small"
                                            status="warning"
                                            suffix={
                                              isSelectedEmptyDraft(relation) ? (
                                                <Tooltip
                                                  title={t("panel_pending", {
                                                    p0: relationLabel(
                                                      relationType,
                                                      t
                                                    )
                                                  })}
                                                >
                                                  <InfoIcon
                                                    aria-label={t(
                                                      "panel_pending",
                                                      {
                                                        p0: relationLabel(
                                                          relationType,
                                                          t
                                                        )
                                                      }
                                                    )}
                                                    className="word-relation-unlinked-icon"
                                                    role="note"
                                                  />
                                                </Tooltip>
                                              ) : undefined
                                            }
                                            value={
                                              member.pending_target_gloss ?? ""
                                            }
                                          />

                                          {group.length > 1 ? (
                                            <RelationDeleteButton
                                              label={t("panel_meaning", {
                                                p0: relationLabel(
                                                  relationType,
                                                  t
                                                ),
                                                p1: glossIndex + 1
                                              })}
                                              onDelete={() => {
                                                const remaining = group.filter(
                                                  (item) =>
                                                    item.id !== member.id
                                                );
                                                const rowKey =
                                                  relationRowKeys.current.get(
                                                    relation.id
                                                  ) ?? relation.id;
                                                for (const item of remaining)
                                                  relationRowKeys.current.set(
                                                    item.id,
                                                    rowKey
                                                  );
                                                change((draft) => {
                                                  const target =
                                                    draft.pos[posIndex]!.senses[
                                                      senseIndex
                                                    ]!;
                                                  target.relations =
                                                    replaceRelationGroup(
                                                      target.relations,
                                                      group,
                                                      remaining
                                                    );
                                                });
                                              }}
                                            />
                                          ) : null}
                                        </Flex>
                                      ))}
                                    </Flex>
                                  )}
                                </RelationSortScope>
                                {relationType === "derivative" ? (
                                  <Button
                                    aria-label={t("panel_add_meaning", {
                                      p0: relationLabel(relationType, t)
                                    })}
                                    size="small"
                                    type="dashed"
                                    icon={<PlusIcon />}
                                    onClick={() =>
                                      change((draft) => {
                                        const target =
                                          draft.pos[posIndex]!.senses[
                                            senseIndex
                                          ]!;
                                        const added = {
                                          ...relation,
                                          id: idFactory()
                                        };
                                        delete added.pending_target_gloss;
                                        const rowKey =
                                          relationRowKeys.current.get(
                                            relation.id
                                          ) ?? relation.id;
                                        for (const member of [...group, added])
                                          relationRowKeys.current.set(
                                            member.id,
                                            rowKey
                                          );
                                        target.relations = replaceRelationGroup(
                                          target.relations,
                                          group,
                                          [...group, added]
                                        );
                                      })
                                    }
                                  >
                                    {t("panel_add_meaning_2")}
                                  </Button>
                                ) : null}
                              </Flex>
                            ) : (
                              <Flex
                                className="word-relation-sense"
                                vertical
                                gap={6}
                              >
                                <Select
                                  aria-label={t("panel_target_meaning", {
                                    p0: relationLabel(relationType, t)
                                  })}
                                  className="word-relation-sense"
                                  disabled={
                                    disabled || !relation.target_word_id
                                  }
                                  mode={
                                    relationType === "derivative"
                                      ? "multiple"
                                      : undefined
                                  }
                                  maxTagCount={
                                    relationType === "derivative"
                                      ? 0
                                      : undefined
                                  }
                                  maxTagPlaceholder={(omitted) =>
                                    t("panel_selected_meanings", {
                                      p0: omitted.length
                                    })
                                  }
                                  onChange={(selection: string | string[]) => {
                                    if (
                                      relationType === "contrast" &&
                                      (senseSearch?.wordId !==
                                        relation.target_word_id ||
                                        relatedSenses.isFetching ||
                                        relatedSenses.isError ||
                                        !relatedSenses.data?.publication_id ||
                                        !relatedSenses.data.senses.some(
                                          (sense) =>
                                            sense.sense_id === selection
                                        ))
                                    )
                                      return;
                                    const discovered =
                                      knownWordFor(relation) ??
                                      searchWords.find(
                                        (word) =>
                                          word.word_id ===
                                          relation.target_word_id
                                      );
                                    const selectedChoice: RelatedWordChoice = {
                                      word_id: relation.target_word_id!,
                                      headword:
                                        discovered?.headword ??
                                        relationDisplaySnapshots?.[relation.id]
                                          ?.headword ??
                                        "",
                                      matchedHeadword:
                                        discovered?.matchedHeadword ?? "",
                                      status: discovered?.status ?? "published",
                                      publicationId:
                                        relatedSenses.data?.publication_id ??
                                        discovered?.publicationId,
                                      senses: activeSenses.length
                                        ? activeSenses
                                        : (discovered?.senses ?? [])
                                    };
                                    if (
                                      relationType === "contrast" &&
                                      !selectedChoice.publicationId
                                    )
                                      return;
                                    setKnownWords((current) => ({
                                      ...current,
                                      [relation.id]: selectedChoice
                                    }));
                                    const replacement =
                                      relationType === "derivative"
                                        ? selectDerivativeSenses(
                                            group,
                                            selection as string[],
                                            idFactory
                                          )
                                        : undefined;
                                    if (replacement) {
                                      const rowKey =
                                        relationRowKeys.current.get(
                                          relation.id
                                        ) ?? relation.id;
                                      for (const item of replacement)
                                        relationRowKeys.current.set(
                                          item.id,
                                          rowKey
                                        );
                                    }
                                    change((draft) => {
                                      const draftSense =
                                        draft.pos[posIndex]!.senses[
                                          senseIndex
                                        ]!;
                                      if (replacement) {
                                        draftSense.relations =
                                          replaceRelationGroup(
                                            draftSense.relations,
                                            group,
                                            replacement
                                          );
                                      } else {
                                        // 单选路径没有空值兜底：写空会造出「有词条没词义」
                                        // 的半绑定，那个形状存不进库。今天不可达只因为这个
                                        // Select 没开 allowClear，谁开了就要在这里先接住。
                                        const selected =
                                          draftSense.relations.find(
                                            (item) => item.id === relation.id
                                          )!;
                                        selected.target_sense_id =
                                          selection as string;
                                        if (relationType === "contrast")
                                          (
                                            selected as NextWordRelation
                                          ).target_publication_id =
                                            selectedChoice.publicationId;
                                      }
                                    });
                                  }}
                                  onOpenChange={(open) => {
                                    setSearching(undefined);
                                    setSenseSearch(
                                      open
                                        ? {
                                            wordId: relation.target_word_id!,
                                            relationType,
                                            publicationId:
                                              knownWordFor(relation)
                                                ?.publicationId
                                          }
                                        : undefined
                                    );
                                  }}
                                  loading={
                                    senseSearch?.wordId ===
                                      relation.target_word_id &&
                                    relatedSenses.isFetching
                                  }
                                  popupRender={(menu) => (
                                    <>
                                      {menu}
                                      {senseSearch?.wordId ===
                                        relation.target_word_id &&
                                        relatedSenses.isError && (
                                          <Button
                                            size="small"
                                            type="link"
                                            onClick={() =>
                                              void relatedSenses.refetch()
                                            }
                                          >
                                            {t(
                                              "panel_could_not_load_meanings_retry_or_select_the_entry_again"
                                            )}
                                          </Button>
                                        )}
                                    </>
                                  )}
                                  options={Array.from(
                                    new Map(
                                      [
                                        ...(relationType === "contrast" &&
                                        senseSearch?.wordId ===
                                          relation.target_word_id
                                          ? []
                                          : group
                                        )
                                          .filter(
                                            (item) => item.target_sense_id
                                          )
                                          .map((item) => ({
                                            sense_id: item.target_sense_id!,
                                            status:
                                              relationDisplaySnapshots?.[
                                                item.id
                                              ]?.target_status,
                                            gloss:
                                              relationDisplaySnapshots?.[
                                                item.id
                                              ]?.gloss ??
                                              t("panel_matched_meaning")
                                          })),
                                        ...(relationType === "contrast" &&
                                        senseSearch?.wordId ===
                                          relation.target_word_id
                                          ? []
                                          : (knownWordFor(relation)?.senses ??
                                            [])),
                                        ...(senseSearch?.wordId ===
                                        relation.target_word_id
                                          ? activeSenses
                                          : [])
                                      ].map((item) => [
                                        item.sense_id,
                                        {
                                          label: (
                                            <span>
                                              {item.gloss ||
                                                t("panel_no_definition")}
                                              {"status" in item &&
                                                item.status === "draft" && (
                                                  <Tag color="warning">
                                                    {t(
                                                      "panel_unpublished_meaning"
                                                    )}
                                                  </Tag>
                                                )}
                                            </span>
                                          ),
                                          value: item.sense_id
                                        }
                                      ])
                                    ).values()
                                  )}
                                  placeholder={t("panel_select_a_meaning")}
                                  size="small"
                                  value={
                                    relationType === "derivative"
                                      ? group.flatMap((item) =>
                                          item.target_sense_id
                                            ? [item.target_sense_id]
                                            : []
                                        )
                                      : relation.target_sense_id
                                  }
                                />
                                {relationType === "derivative" &&
                                group.some((item) => item.target_sense_id) ? (
                                  <RelationSortScope
                                    items={disabled ? [] : group}
                                    scopeId={`${sense.id}:${relation.id}:bound-glosses`}
                                    onChange={(next) => {
                                      const rowKey =
                                        relationRowKeys.current.get(
                                          relation.id
                                        ) ?? relation.id;
                                      for (const item of next)
                                        relationRowKeys.current.set(
                                          item.id,
                                          rowKey
                                        );
                                      change((draft) => {
                                        const target =
                                          draft.pos[posIndex]!.senses[
                                            senseIndex
                                          ]!;
                                        target.relations = replaceRelationGroup(
                                          target.relations,
                                          group,
                                          next
                                        );
                                      });
                                    }}
                                  >
                                    {(glossSorting) => (
                                      <Flex
                                        vertical
                                        gap={6}
                                        className={
                                          group.length > 1
                                            ? "word-relation-glosses-connected"
                                            : undefined
                                        }
                                      >
                                        {/* 不再二次过滤，让排序 items 与 glossIndex 同源。
                                            组内不会出现「部分带 sense_id」的混合形状：
                                            selectDerivativeSenses 只产出全绑定或单条无词义，
                                            ensureV3MeaningsForForms 删关系是整条删，
                                            混合形状则会被 toWritableMeanings 拦在加载期。 */}
                                        {group.map((member, glossIndex) => (
                                          <Flex
                                            key={member.id}
                                            gap={6}
                                            align="center"
                                            className={sortableRowClass(
                                              "word-relation-gloss-row",
                                              glossSorting,
                                              glossIndex
                                            )}
                                            onDragOver={(event) => {
                                              event.stopPropagation();
                                              glossSorting.handleDragOver(
                                                event,
                                                glossIndex
                                              );
                                            }}
                                            onDragLeave={(event) => {
                                              event.stopPropagation();
                                              glossSorting.handleDragLeave();
                                            }}
                                            onDrop={(event) => {
                                              event.stopPropagation();
                                              glossSorting.handleDrop(
                                                event,
                                                glossIndex
                                              );
                                            }}
                                          >
                                            <span
                                              className="word-relation-drop-line"
                                              aria-hidden
                                            />
                                            <SortableDragHandle
                                              sorting={glossSorting}
                                              index={glossIndex}
                                              label={t("panel_drag_meaning", {
                                                p0: relationLabel(
                                                  relationType,
                                                  t
                                                ),
                                                p1: glossIndex + 1
                                              })}
                                              singleItemTitle={t(
                                                "panel_at_least_two_meanings_are_needed"
                                              )}
                                              dragImageSelector=".word-relation-gloss-row"
                                            />
                                            {/* tabIndex 让校验问题能定位到这一行：
                                                focusRenderedTarget 靠 focus() 后比对
                                                activeElement，不可聚焦的元素会让它白跑
                                                十轮重试，等于挂了个跳不过去的假锚点。 */}
                                            <Typography.Text
                                              className="word-relation-bound-gloss"
                                              data-v3-field="target_sense_id"
                                              data-v3-node-id={member.id}
                                              tabIndex={-1}
                                              ellipsis={{
                                                tooltip: boundGlossText(member)
                                              }}
                                            >
                                              {boundGlossText(member)}
                                            </Typography.Text>
                                            {/* 与手动词义一致：只剩一条时不给词义级删除，
                                                  免得同一个「删」在两处含义不同——这里删的是
                                                  一条词义，整条关联去掉走行级删除。想清空也可以
                                                  在上面的多选里取消最后一条，那等于删整条。 */}
                                            {group.length > 1 ? (
                                              <RelationDeleteButton
                                                label={t("panel_meaning", {
                                                  p0: relationLabel(
                                                    relationType,
                                                    t
                                                  ),
                                                  p1: glossIndex + 1
                                                })}
                                                onDelete={() => {
                                                  const remaining =
                                                    group.filter(
                                                      (item) =>
                                                        item.id !== member.id
                                                    );
                                                  const rowKey =
                                                    relationRowKeys.current.get(
                                                      relation.id
                                                    ) ?? relation.id;
                                                  for (const item of remaining)
                                                    relationRowKeys.current.set(
                                                      item.id,
                                                      rowKey
                                                    );
                                                  change((draft) => {
                                                    const target =
                                                      draft.pos[posIndex]!
                                                        .senses[senseIndex]!;
                                                    target.relations =
                                                      replaceRelationGroup(
                                                        target.relations,
                                                        group,
                                                        remaining
                                                      );
                                                  });
                                                }}
                                              />
                                            ) : null}
                                          </Flex>
                                        ))}
                                      </Flex>
                                    )}
                                  </RelationSortScope>
                                ) : null}
                              </Flex>
                            )}
                            {relationInputIssue(relation) ? (
                              <div
                                className="word-relation-input-error"
                                role="alert"
                              >
                                {relationInputIssue(relation)}
                              </div>
                            ) : null}
                            <RelationDeleteButton
                              label={relationLabel(relationType, t)}
                              onDelete={() =>
                                change((draft) => {
                                  const draftSense =
                                    draft.pos[posIndex]!.senses[senseIndex]!;
                                  draftSense.relations = replaceRelationGroup(
                                    draftSense.relations,
                                    group,
                                    []
                                  );
                                })
                              }
                            />
                          </div>
                        ))}
                      </Flex>
                    )}
                  </RelationSortScope>
                )}
                {!relations.length && renderEmpty?.(relationType)}
                <EmptyState
                  empty={!relations.length}
                  description={
                    disabled && !renderEmpty
                      ? t(`relations_empty_${relationType}`)
                      : undefined
                  }
                >
                  <Button
                    block
                    className="word-section-add-button"
                    icon={<PlusIcon aria-hidden />}
                    onClick={() => {
                      const relation = newRelation(idFactory, relationType);
                      change((draft) => {
                        draft.pos[posIndex]!.senses[senseIndex]!.relations.push(
                          relation
                        );
                      });
                      setSearching({ relationId: relation.id, query: "" });
                    }}
                    size="small"
                    type="dashed"
                  >
                    {t(`relations_add_${relationType}`)}
                  </Button>
                </EmptyState>
              </div>
            </SenseSectionBody>
          </Card>
        );
      })}
    </div>
  );
}
