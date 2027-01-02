import {
  useLexiconEditorTranslation,
  createLexiconEditorMessage,
  lexiconEditorMessageText,
  type LexiconEditorMessage,
  defaultLexiconEditorTranslation,
  type LexiconEditorTranslation
} from "../../i18n/editor";
import { regionalVariants } from "@tsz/shared";
import { useFormTypeLabel } from "../../part-of-speech/FormTypeLabels";
import { usePartOfSpeechLabel } from "../../part-of-speech/PartOfSpeechLabels";
import {
  Alert,
  Button,
  Empty,
  Flex,
  Spin,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import { Cascader } from "@nyaapet/ui/admin/forms";
import type {
  AdminWordV3,
  DraftMeaningsStepContentWritableV3,
  PhraseComponentUsageV3,
  PublishedSentenceTargetCandidateV3,
  TextLinkViaPhraseV3
} from "@tsz/types";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { expandFormContents, type AdminDialectPreference } from "@tsz/shared";
import { useDialectPreference } from "@/features/settings/useDialectPreference";
import { createV3WordRequests } from "../api";
import { dialectLabel } from "../presentation";
import { boundFormGroupIds } from "../meaningsModel";
import "./V3SentenceTargetDiscovery.css";
import { HttpError } from "@tsz/api-client/http";

type ResolvedUsage = Extract<PhraseComponentUsageV3, { state: "resolved" }>;
export type ResolvedTarget = Omit<ResolvedUsage, "id" | "literal">;

type TargetIdentity = Pick<
  ResolvedTarget,
  | "target_word_id"
  | "target_pos_id"
  | "target_form_id"
  | "target_variant_id"
  | "target_meaning_id"
>;

interface CandidateSearchState {
  pending: boolean;
  loadingMore: boolean;
  candidates: PublishedSentenceTargetCandidateV3[];
  nextCursor?: string;
  truncated: boolean;
  error?: LexiconEditorMessage;
  stale?: boolean;
}

const initialSearchState: CandidateSearchState = {
  pending: true,
  loadingMore: false,
  candidates: [],
  truncated: false
};

interface CandidateMeaning {
  meaningId: string;
  gloss: string;
  // 展示合并不改变持久化身份：每个词义保留所有可用地区坐标。
  usages: ResolvedTarget[];
}

/**
 * 第二层：词形（不设词性层，产品图定稿 2026-09-02）。
 * 数据源为候选自带的全词形清单（forms），命中的那一行标「命中」。
 */
interface CandidateFormGroup {
  formKey: string;
  posId: string;
  formId: string;
  formLabel: string;
  posLabel: string;
  matched: boolean;
  meanings: CandidateMeaning[];
}

interface CandidateEntryGroup {
  entryId: string;
  headword: string;
  kind: PublishedSentenceTargetCandidateV3["kind"];
  /** 当前候选集合没有该词条的发布快照；具体依赖还需看叶子目标的 publication_id。 */
  draft: boolean;
  formGroups: CandidateFormGroup[];
}

interface PhraseComponentChoice {
  key: string;
  literal: string;
  gloss: string;
  target: ResolvedTarget;
  via: TextLinkViaPhraseV3;
}

function phraseComponentKey(via: TextLinkViaPhraseV3): string {
  return `${via.word_id}:${via.publication_id ?? "draft"}:${via.meaning_id}:${via.component_id}`;
}

interface CascaderOptionNode {
  value: string;
  label: ReactNode;
  // 单选 Cascader 默认 changeOnSelect=false，只在词义叶子提交，父级（词条/词形）天然
  // 只用于展开、不可选，无需再靠 disableCheckbox 屏蔽复选框。
  children?: CascaderOptionNode[];
  isLeaf?: boolean;
  disabled?: boolean;
  loading?: boolean;
  component?: PhraseComponentChoice;
  target?: ResolvedTarget;
  viaPhrase?: TextLinkViaPhraseV3;
}

function cascaderOptionsFromGroups(
  groups: CandidateEntryGroup[],
  selectedTarget?: TargetIdentity,
  readOnly = false,
  preferredTarget?: TargetIdentity,
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
): CascaderOptionNode[] {
  return groups.map((group) => {
    const draftTag = group.draft ? (
      <Tag className="v3-component-usage-draft">{t("panel_draft")}</Tag>
    ) : null;
    // 没有词义就没有可关联的叶子：留一条禁用行说明原因（草稿常见——词义步还没保存），
    // 免得用户以为词条不存在。
    if (group.formGroups.length === 0) {
      return {
        value: group.entryId,
        disabled: true,
        isLeaf: true,
        label: (
          <span className="v3-component-usage-entry">
            <Typography.Text className="tsz-words" type="secondary">
              {group.headword}
              {t("panel_no_meanings_yet")}
            </Typography.Text>
            {draftTag}
          </span>
        )
      };
    }
    const posLabels = new Set(
      group.formGroups.map((formGroup) => formGroup.posLabel)
    );
    return {
      value: group.entryId,
      label: (
        <span className="v3-component-usage-entry">
          <Typography.Text className="tsz-words" strong>
            {group.headword}
          </Typography.Text>
          {draftTag}
        </span>
      ),
      children: group.formGroups.map((formGroup) => {
        // 空白词义不可新选；已有绑定保留回显，避免隐藏需要清理的关联。
        const meanings = formGroup.meanings.filter(
          (meaning) =>
            meaning.gloss.trim().length > 0 ||
            meaning.usages.some(
              (usage) =>
                selectedTarget && leafKeyOf(usage) === leafKeyOf(selectedTarget)
            )
        );
        return {
          value: formGroup.formKey,
          disabled: meanings.length === 0,
          isLeaf: meanings.length === 0,
          label: (
            // 命中行只靠颜色区分，不再占一个「命中」标签的宽度。
            <span
              className={
                formGroup.matched
                  ? "tsz-words v3-component-usage-matched-form"
                  : "tsz-words"
              }
              style={{ fontWeight: 700 }}
            >
              {posLabels.size > 1
                ? `${formGroup.formLabel}（${formGroup.posLabel}）`
                : formGroup.formLabel}
              {meanings.length === 0
                ? t("panel_no_linkable_meanings_yet")
                : null}
            </span>
          ),
          children: meanings.map((meaning) => {
            // 单选：词义叶子前挂一个 radio 圆点回显选中态；选择本身仍由级联叶子的点击驱动。
            const selected = meaning.usages.find(
              (usage) =>
                selectedTarget && leafKeyOf(usage) === leafKeyOf(selectedTarget)
            );
            const preferred = meaning.usages.find(
              (usage) =>
                preferredTarget &&
                leafKeyOf(usage) === leafKeyOf(preferredTarget)
            );
            const target = selected ?? preferred ?? meaning.usages[0];
            return {
              value: meaning.meaningId,
              target,
              disabled: readOnly || meaning.gloss.trim().length === 0,
              label: (
                <span className="v3-component-usage-meaning">
                  <span
                    aria-hidden
                    className={`v3-component-usage-radio${selected ? " is-checked" : ""}`}
                  />
                  {meaning.gloss.trim() || t("panel_meaning_not_entered")}
                  {target && !target.target_publication_id && (
                    <Tag className="v3-component-usage-draft">
                      {t("panel_unpublished_target")}
                    </Tag>
                  )}
                </span>
              )
            };
          })
        };
      })
    };
  });
}

function formKeyOf(target: TargetIdentity): string {
  return `${target.target_word_id}#${target.target_pos_id}#${target.target_form_id}#${target.target_variant_id}`;
}

function leafKeyOf(target: TargetIdentity): string {
  return `${formKeyOf(target)}:${target.target_meaning_id}`;
}

/** 候选 → 级联三层分组。 */
function groupsFromCandidates(
  candidates: readonly PublishedSentenceTargetCandidateV3[],
  preference: AdminDialectPreference,
  keepVariantIds: ReadonlySet<string>,
  selfEntryId: string | undefined,
  formTypeLabel: (code: string) => string,
  posLabelOf: (code: string) => string,
  // 正文会先过滤方言；标签仍需全量拼写信息，避免把通用拼写误标成美式拼写。
  spellingCandidates: readonly PublishedSentenceTargetCandidateV3[] = candidates,
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
): CandidateEntryGroup[] {
  const byEntry = new Map<string, CandidateEntryGroup>();
  for (const candidate of candidates) {
    // 等值匹配也会命中正在编辑的词条自身的词面；后端不许自指，
    // 留着只会让用户选完在保存时被拒。
    if (selfEntryId !== undefined && candidate.entry_id === selfEntryId)
      continue;
    const entry: CandidateEntryGroup = byEntry.get(candidate.entry_id) ?? {
      entryId: candidate.entry_id,
      headword: candidate.headword,
      kind: candidate.kind,
      draft: candidate.publication_id === undefined,
      formGroups: []
    };
    entry.draft &&= candidate.publication_id === undefined;
    if (candidate.publication_id) entry.headword = candidate.headword;
    // 没有词义的候选无从关联；不造可勾选却写不出数据的空节点，只留一条禁用的词条行。
    if (candidate.meanings.length === 0) {
      if (!byEntry.has(candidate.entry_id))
        byEntry.set(candidate.entry_id, entry);
      continue;
    }
    const posName = posLabelOf(candidate.pos);
    // 词形层来自候选的全词形清单。命中标识只在有区间证据时给：关键字检索没有句子区间，
    // 后端把 matches 置空，此时任何词形都谈不上「命中」。
    const hasEvidence = candidate.matches.length > 0;
    for (const form of candidate.forms) {
      // 没有可搭配原形的词形不可作成分目标（V2 发布的目标、或未挂进变化组）。
      if (form.base_form_ids.length === 0) continue;
      // 词形层只给一侧：不分英美的词条给 common，分英美的按管理员方言偏好取一侧。
      // 例外是已经关联上的词形——哪怕落在非偏好侧也要留着，否则用户解除不了它。
      if (
        form.dialect !== "common" &&
        form.dialect !== preference &&
        !keepVariantIds.has(form.variant_id)
      )
        continue;
      // 只折叠同一具体词形的完全相同拼写；不归一化大小写或跨词性／变化组去重。
      const formKey = JSON.stringify([
        candidate.entry_id,
        candidate.pos_id,
        form.form_id,
        form.spelling
      ]);
      let formGroup = entry.formGroups.find((item) => item.formKey === formKey);
      if (!formGroup) {
        formGroup = {
          formKey,
          posId: candidate.pos_id,
          formId: form.form_id,
          // 方言后缀仅用于区分实际拼写差异，不把发音差异展示成词形差异。
          formLabel:
            form.dialect === "common" ||
            form.dialect === preference ||
            spellingCandidates.some(
              (otherCandidate) =>
                otherCandidate.entry_id === candidate.entry_id &&
                otherCandidate.pos_id === candidate.pos_id &&
                otherCandidate.forms.some(
                  (other) =>
                    other.form_id === form.form_id &&
                    other.variant_id !== form.variant_id &&
                    other.spelling === form.spelling
                )
            )
              ? `${formTypeLabel(form.form_type)} ${form.spelling}`
              : `${formTypeLabel(form.form_type)} ${form.spelling}（${dialectLabel(form.dialect, t)}）`,
          posLabel: posName,
          matched: false,
          meanings: []
        };
        entry.formGroups.push(formGroup);
      }
      formGroup.matched ||=
        hasEvidence &&
        form.form_id === candidate.matched_form_id &&
        form.variant_id === candidate.matched_variant_id;
      for (const meaning of candidate.meanings) {
        if (
          form.allowed_meaning_ids !== undefined &&
          !form.allowed_meaning_ids.includes(meaning.meaning_id)
        )
          continue;
        let groupedMeaning = formGroup.meanings.find(
          (item) => item.meaningId === meaning.meaning_id
        );
        if (!groupedMeaning) {
          groupedMeaning = {
            meaningId: meaning.meaning_id,
            gloss: meaning.gloss,
            usages: []
          };
          formGroup.meanings.push(groupedMeaning);
        }
        if (meaning.publication_id) groupedMeaning.gloss = meaning.gloss;
        const existingUsage = groupedMeaning.usages.findIndex(
          (usage) => usage.target_variant_id === form.variant_id
        );
        if (existingUsage !== -1) {
          // 同一具体节点优先发布快照，不依赖查询排序或分页到达顺序。
          if (
            groupedMeaning.usages[existingUsage]!.target_publication_id ||
            !meaning.publication_id
          )
            continue;
          groupedMeaning.usages.splice(existingUsage, 1);
        }
        const usage: ResolvedTarget = {
          state: "resolved",
          target_word_id: candidate.entry_id,
          // 发布/词性/原形以词义自带的为准：候选层的值只对命中词形成立。
          // 草稿候选没有发布版本，键也不写——后端按「缺省即草稿」判定。
          ...(meaning.publication_id
            ? { target_publication_id: meaning.publication_id }
            : {}),
          target_pos_id: meaning.pos_id,
          // 后端要求所选词形与原形同组：候选词形自带可搭配的原形清单，
          // 词义自带的原形在清单内就沿用，否则取清单里的任意一个。
          target_base_form_id: form.base_form_ids.includes(meaning.base_form_id)
            ? meaning.base_form_id
            : form.base_form_ids[0]!,
          target_meaning_id: meaning.meaning_id,
          target_form_id: form.form_id,
          target_variant_id: form.variant_id,
          target_dialect: form.dialect,
          target_form_type: form.form_type,
          target_headword: candidate.headword,
          target_gloss: meaning.gloss
        };
        // 无旧关联时按偏好选真实变体，而不是依赖返回顺序；非偏好侧仍可回显。
        if (form.dialect === "common" || form.dialect === preference)
          groupedMeaning.usages.unshift(usage);
        else groupedMeaning.usages.push(usage);
      }
    }
    if (entry.formGroups.length > 0) byEntry.set(candidate.entry_id, entry);
  }
  return [...byEntry.values()];
}

function moveToFront<T>(items: readonly T[], index: number): T[] {
  if (index <= 0 || index >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.unshift(item!);
  return next;
}

/**
 * 任务 #34：给例句里的片段选「关联单词」时，把例句所处的词义默认排到第一位。
 * 当前词条优先，当前词性的全部词形优先；词性及组内词形按 Step 2 顺序排列。
 * 词形内仍将当前词义置顶。目标词条不在候选里时不改变既有候选顺序。
 */
function prioritizeDefaultTarget(
  groups: CandidateEntryGroup[],
  entryId: string | undefined,
  meaningId: string | undefined,
  posId: string | undefined,
  forms: AdminWordV3["forms"] | undefined
): CandidateEntryGroup[] {
  if (entryId === undefined) return groups;
  const entryIndex = groups.findIndex((group) => group.entryId === entryId);
  if (entryIndex === -1) return groups;
  const entry = groups[entryIndex]!;
  const formGroups = entry.formGroups.map((form) => {
    const meaningIndex =
      meaningId === undefined
        ? -1
        : form.meanings.findIndex((meaning) => meaning.meaningId === meaningId);
    return meaningIndex <= 0
      ? form
      : { ...form, meanings: moveToFront(form.meanings, meaningIndex) };
  });
  // Step 2 按词性 → 变化组 → 成员顺序展示。同一词形跨组出现时取首次位置。
  const posOrder = new Map(forms?.pos.map((pos, index) => [pos.pos_id, index]));
  const formOrder = new Map(
    forms?.pos.map((pos) => [
      pos.pos_id,
      new Map(
        [
          ...new Set([
            ...pos.form_groups.flatMap((group) =>
              group.members.map((member) => member.form_id)
            ),
            ...pos.forms.map((form) => form.id)
          ])
        ].map((id, index) => [id, index])
      )
    ])
  );
  const currentPosId =
    posId ??
    formGroups.find((form) =>
      form.meanings.some((meaning) => meaning.meaningId === meaningId)
    )?.posId;
  const rank = (order: ReadonlyMap<string, number> | undefined, id: string) =>
    order?.get(id) ?? Number.MAX_SAFE_INTEGER;
  const orderedEntry: CandidateEntryGroup = {
    ...entry,
    formGroups: [...formGroups].sort(
      (a, b) =>
        Number(b.posId === currentPosId) - Number(a.posId === currentPosId) ||
        rank(posOrder, a.posId) - rank(posOrder, b.posId) ||
        (a.posId === b.posId
          ? rank(formOrder.get(a.posId), a.formId) -
            rank(formOrder.get(b.posId), b.formId)
          : 0)
    )
  };
  return moveToFront(
    groups.map((group, index) => (index === entryIndex ? orderedEntry : group)),
    entryIndex
  );
}

export function V3TargetCascader({
  literal,
  targets,
  onReplace,
  selfEntryId,
  prioritizedEntryId,
  prioritizedMeaningId,
  prioritizedPosId,
  prioritizedForms,
  targetKind,
  phraseSelection = "components",
  draftOnly = false,
  sourceDialect,
  readOnly = false,
  selectedTarget,
  currentDraft
}: {
  currentDraft?: {
    id: string;
    forms?: AdminWordV3["forms"];
    meanings?: DraftMeaningsStepContentWritableV3;
  };
  literal: string;
  readOnly?: boolean;
  selectedTarget?: TargetIdentity;
  targets: readonly ResolvedTarget[];
  onReplace: (next: ResolvedTarget[], viaPhrase?: TextLinkViaPhraseV3) => void;
  selfEntryId?: string;
  /** 例句所处词条：有值时把它（及其词义）排到候选首位，见 prioritizeDefaultTarget。 */
  prioritizedEntryId?: string;
  /** 例句所处词义：在各词形的词义列表中优先显示。 */
  prioritizedMeaningId?: string;
  /** 当前词性全部置顶，其余按当前词条 Step 2 的词性、组、成员顺序。 */
  prioritizedPosId?: string;
  prioritizedForms?: AdminWordV3["forms"];
  targetKind?: "word" | "phrase";
  phraseSelection?: "components" | "entry";
  draftOnly?: boolean;
  sourceDialect?: "common" | "uk" | "us";
}) {
  const { t } = useLexiconEditorTranslation();
  const formTypeLabel = useFormTypeLabel();
  const posLabelOf = usePartOfSpeechLabel();
  const includePhraseComponents =
    targetKind === "phrase" && phraseSelection === "components";
  const [componentResults, setComponentResults] = useState<
    Record<
      string,
      {
        pending: boolean;
        candidates: readonly PublishedSentenceTargetCandidateV3[];
        error?: boolean;
        truncated?: boolean;
      }
    >
  >({});
  const [failedComponent, setFailedComponent] =
    useState<PhraseComponentChoice>();
  const requests = useMemo(() => createV3WordRequests(), []);
  const { preference } = useDialectPreference();
  // 存量关联所在的词形变体：过滤时要放行，否则非偏好侧的旧关联无法解除。
  // 取打开那一刻的快照——跟着 targets 走的话，取消勾选会让该行当场从级联里消失，
  // 误点无法回勾。面板每次打开都按 key 重挂，所以快照不会过期。
  const [selectedVariantIds] = useState(
    () =>
      new Set([
        ...targets.map((target) => target.target_variant_id),
        ...(selectedTarget ? [selectedTarget.target_variant_id] : [])
      ])
  );
  const [initialTarget] = useState(() => selectedTarget ?? targets[0]);
  const [searchState, setSearchState] = useState(initialSearchState);
  const searchActions = useRef<{ more: () => void; reload: () => void } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    let busy = false;
    let nextCursor: string | undefined;
    const controller = new AbortController();
    const load = async (append: boolean) => {
      if (busy || !active || (append && !nextCursor)) return;
      busy = true;
      const cursor = append ? nextCursor : undefined;
      setSearchState((previous) =>
        append
          ? { ...previous, loadingMore: true, error: undefined, stale: false }
          : initialSearchState
      );
      try {
        const response = await requests.searchComponentTargets(
          {
            schema_version: 3,
            q: literal,
            match: "exact",
            ...(phraseSelection === "entry" ? { include_drafts: true } : {}),
            ...(draftOnly ? { draft_only: true } : {}),
            ...(targetKind ? { kind: targetKind } : {}),
            page_size: 50,
            ...(cursor ? { cursor } : {})
          },
          controller.signal
        );
        if (!active) return;
        nextCursor = response.next_cursor;
        const candidates = response.matches.filter(
          (candidate) => !targetKind || candidate.kind === targetKind
        );
        setSearchState((previous) => ({
          pending: false,
          loadingMore: false,
          candidates: append
            ? [...previous.candidates, ...candidates]
            : candidates,
          truncated: response.truncated,
          nextCursor
        }));
      } catch (error) {
        if (!active) return;
        const stale =
          append &&
          error instanceof HttpError &&
          error.code === "invalid_query" &&
          error.problem?.field === "cursor";
        setSearchState((previous) => ({
          ...previous,
          pending: false,
          loadingMore: false,
          stale,
          error: stale
            ? createLexiconEditorMessage(
                "panel_the_lexicon_changed_reload_candidates_existing_links_are_retained"
              )
            : append
              ? createLexiconEditorMessage(
                  "panel_could_not_load_more_loaded_candidates_are_retained_try_again"
                )
              : createLexiconEditorMessage(
                  "panel_lexicon_query_failed_try_again_later_existing_links_are_unaffected"
                )
        }));
      } finally {
        busy = false;
      }
    };
    searchActions.current = {
      more: () => void load(true),
      reload: () => void load(false)
    };
    void load(false);
    return () => {
      active = false;
      searchActions.current = null;
      controller.abort();
    };
  }, [literal, targetKind, phraseSelection, draftOnly, requests]);

  const state = {
    ...searchState,
    loadMore: () => searchActions.current?.more(),
    reload: () => searchActions.current?.reload()
  };
  const componentGeneration = useRef({ active: false });
  const componentPending = useRef(new Set<string>());
  useEffect(() => {
    const context = componentGeneration;
    context.current = { active: true };
    componentPending.current.clear();
    setComponentResults({});
    setFailedComponent(undefined);
    return () => {
      context.current.active = false;
    };
  }, [literal, targetKind]);

  const candidates = useMemo(
    () =>
      state.candidates.flatMap((candidate) => {
        if (candidate.entry_id !== currentDraft?.id) return [candidate];
        if (candidate.publication_id) return [];
        const pos = (
          currentDraft.forms
            ? expandFormContents(currentDraft.forms)
            : undefined
        )?.pos.find((item) => item.pos_id === candidate.pos_id);
        const meanings = currentDraft.meanings?.pos.find(
          (item) => item.pos_id === candidate.pos_id
        )?.meanings;
        return [
          {
            ...candidate,
            meanings: currentDraft.meanings
              ? candidate.meanings.flatMap((meaning) => {
                  const current = meanings?.find(
                    (item) => item.id === meaning.meaning_id
                  );
                  if (!current) return [];
                  const definition = current.definitions.find(
                    (item) =>
                      item.definition_mode === "zh_definition" ||
                      item.definition_mode === "zh_sentence"
                  );
                  return [
                    {
                      ...meaning,
                      gloss:
                        definition && "text" in definition.content
                          ? definition.content.text
                          : ""
                    }
                  ];
                })
              : candidate.meanings,
            forms: currentDraft.forms
              ? candidate.forms.flatMap((form) => {
                  const current = pos?.forms.find(
                    (item) => item.id === form.form_id
                  );
                  if (!current) return [];
                  const variants = current.regional_variants;
                  const variant = regionalVariants(variants).find(
                    (item) =>
                      item.id === form.variant_id &&
                      item.spelling === form.spelling
                  );
                  if (!variant) return [];
                  const group = pos?.form_groups.find((item) =>
                    item.members.some(
                      (member) => member.form_id === form.form_id
                    )
                  );
                  return [
                    {
                      ...form,
                      base_form_ids: form.base_form_ids.filter(
                        (id) =>
                          pos?.forms.some((item) => item.id === id) &&
                          (id === form.form_id ||
                            group?.members.some(
                              (member) => member.form_id === id
                            ))
                      ),
                      ...(currentDraft.meanings
                        ? {
                            allowed_meaning_ids:
                              meanings
                                ?.filter(
                                  (meaning) =>
                                    group &&
                                    (group.scope === "general" ||
                                      boundFormGroupIds(meaning).includes(
                                        group.id
                                      ))
                                )
                                .map((meaning) => meaning.id) ?? []
                          }
                        : {})
                    }
                  ];
                })
              : candidate.forms
          }
        ];
      }),
    [state.candidates, currentDraft]
  );

  const directCandidates = useMemo(() => {
    if (phraseSelection !== "entry") return candidates;
    const normalize = (text: string) =>
      text
        .normalize("NFKC")
        .trim()
        .replace(/\s+/gu, " ")
        .replace(/[‘’ʼ]/gu, "'")
        .replace(/[‐‑‒–—−]/gu, "-")
        .toLowerCase();
    return candidates.map((candidate) => ({
      ...candidate,
      forms: candidate.forms.filter(
        (form) =>
          normalize(form.spelling) === normalize(literal) &&
          (!sourceDialect ||
            sourceDialect === "common" ||
            form.dialect === "common" ||
            form.dialect === sourceDialect)
      )
    }));
  }, [candidates, phraseSelection, sourceDialect, literal]);
  const availableVariantIds = useMemo(
    () =>
      phraseSelection === "entry"
        ? new Set([
            ...selectedVariantIds,
            ...directCandidates.flatMap((candidate) =>
              candidate.forms.map((form) => form.variant_id)
            )
          ])
        : selectedVariantIds,
    [phraseSelection, selectedVariantIds, directCandidates]
  );
  const groups = useMemo(
    () =>
      prioritizeDefaultTarget(
        groupsFromCandidates(
          directCandidates,
          preference,
          availableVariantIds,
          selfEntryId,
          formTypeLabel,
          posLabelOf,
          candidates,
          t
        ),
        prioritizedEntryId,
        prioritizedMeaningId,
        prioritizedPosId,
        prioritizedForms
      ),
    [
      preference,
      availableVariantIds,
      selfEntryId,
      directCandidates,
      candidates,
      formTypeLabel,
      posLabelOf,
      t,
      prioritizedEntryId,
      prioritizedMeaningId,
      prioritizedPosId,
      prioritizedForms
    ]
  );
  const phraseComponents = useMemo(() => {
    const entries = new Map<string, Map<string, PhraseComponentChoice>>();
    if (!includePhraseComponents) return entries;
    for (const candidate of state.candidates) {
      if (candidate.kind !== "phrase" || candidate.entry_id === selfEntryId)
        continue;
      const components =
        entries.get(candidate.entry_id) ??
        new Map<string, PhraseComponentChoice>();
      const matchedForm = candidate.forms.find(
        (form) =>
          form.form_id === candidate.matched_form_id &&
          form.variant_id === candidate.matched_variant_id
      );
      for (const meaning of candidate.meanings) {
        if (
          matchedForm?.allowed_meaning_ids !== undefined &&
          !matchedForm.allowed_meaning_ids.includes(meaning.meaning_id)
        )
          continue;
        for (const usage of meaning.component_usages ?? []) {
          if (
            usage.state !== "resolved" ||
            usage.target_word_id === selfEntryId
          )
            continue;
          const { id, literal, ...target } = usage;
          const via: TextLinkViaPhraseV3 = {
            word_id: candidate.entry_id,
            ...(meaning.publication_id
              ? { publication_id: meaning.publication_id }
              : {}),
            meaning_id: meaning.meaning_id,
            component_id: id
          };
          // 同一释义级成分会随英美/词形命中重复返回，按来源身份合并。
          const key = phraseComponentKey(via);
          components.set(key, {
            key,
            literal,
            gloss: meaning.gloss,
            target,
            via
          });
        }
      }
      entries.set(candidate.entry_id, components);
    }
    return entries;
  }, [includePhraseComponents, selfEntryId, state.candidates]);

  const loadComponent = useCallback(
    async (component: PhraseComponentChoice) => {
      if (componentPending.current.has(component.key)) return;
      componentPending.current.add(component.key);
      const generation = componentGeneration.current;
      setFailedComponent(undefined);
      setComponentResults((previous) => ({
        ...previous,
        [component.key]: { pending: true, candidates: [] }
      }));
      try {
        const candidates: PublishedSentenceTargetCandidateV3[] = [];
        let cursor: string | undefined;
        let truncated = false;
        do {
          const response = await requests.searchComponentTargets({
            schema_version: 3,
            q: component.literal,
            entry_id: component.target.target_word_id,
            match: "exact",
            page_size: 50,
            ...(cursor ? { cursor } : {})
          });
          if (!generation.active) return;
          candidates.push(
            ...response.matches.filter(
              (candidate) =>
                candidate.entry_id === component.target.target_word_id
            )
          );
          cursor = response.next_cursor;
          truncated = response.truncated;
        } while (cursor);
        setComponentResults((previous) => ({
          ...previous,
          [component.key]: { pending: false, truncated, candidates }
        }));
      } catch {
        if (!generation.active) return;
        setComponentResults((previous) => ({
          ...previous,
          [component.key]: { pending: false, candidates: [], error: true }
        }));
        setFailedComponent(component);
      } finally {
        if (generation.active) componentPending.current.delete(component.key);
      }
    },
    [requests]
  );
  // 单选：至多一条关联。回填单条路径（存量多于一条时以第一条为准，选新词义时整组替换）。
  const selected = targets[0];
  const displayedTarget = selectedTarget ?? selected;
  const preferredTarget = displayedTarget ?? initialTarget;
  const options = useMemo(() => {
    const entries = cascaderOptionsFromGroups(
      groups,
      displayedTarget,
      readOnly,
      preferredTarget,
      t
    );
    if (!includePhraseComponents) return entries;
    return entries.map((entry, index) => {
      if (groups[index]!.kind !== "phrase") return entry;
      const components = [
        ...(phraseComponents.get(entry.value)?.values() ?? [])
      ];
      return {
        ...entry,
        disabled: components.length === 0,
        label:
          components.length === 0 ? (
            <span className="v3-component-usage-entry">
              <Typography.Text className="tsz-words" type="secondary">
                {groups[index]!.headword}
                {t("panel_no_component_entries_configured")}
              </Typography.Text>
              {groups[index]!.draft ? (
                <Tag className="v3-component-usage-draft">
                  {t("panel_draft")}
                </Tag>
              ) : null}
            </span>
          ) : (
            entry.label
          ),
        children: [
          ...components.map((component): CascaderOptionNode => {
            const result = componentResults[component.key];
            const componentGroups = groupsFromCandidates(
              result?.candidates ?? [],
              preference,
              selectedVariantIds,
              selfEntryId,
              formTypeLabel,
              posLabelOf,
              undefined,
              t
            );
            const forms = cascaderOptionsFromGroups(
              componentGroups,
              undefined,
              readOnly,
              preferredTarget,
              t
            )
              .flatMap((target) => target.children ?? [])
              .map((form) => ({
                ...form,
                children: form.children?.map((meaning) => ({
                  ...meaning,
                  viaPhrase: component.via
                }))
              }));
            return {
              value: component.key,
              label:
                components.filter((item) => item.literal === component.literal)
                  .length > 1
                  ? `${component.literal}（${component.gloss}）`
                  : component.literal,
              component,
              isLeaf: false,
              loading: result?.pending,
              children:
                !result || result.pending
                  ? undefined
                  : forms.length > 0
                    ? forms
                    : [
                        {
                          value: "unavailable",
                          disabled: true,
                          label: result.error
                            ? t("panel_could_not_load_form_meanings")
                            : result.truncated
                              ? t(
                                  "panel_candidates_are_incomplete_no_form_meaning_for_this_component_has_been_found"
                                )
                              : t("panel_no_linkable_form_meanings")
                        }
                      ]
            };
          })
        ]
      };
    });
  }, [
    groups,
    includePhraseComponents,
    phraseComponents,
    componentResults,
    posLabelOf,
    preference,
    selectedVariantIds,
    selfEntryId,
    displayedTarget,
    preferredTarget,
    readOnly,
    formTypeLabel,
    t
  ]);
  const selectedFormKey = useMemo(() => {
    if (!displayedTarget) return undefined;
    if (includePhraseComponents) return undefined;
    const form = groups
      .find((group) => group.entryId === displayedTarget.target_word_id)
      ?.formGroups.find((group) =>
        group.meanings.some((meaning) =>
          meaning.usages.some(
            (usage) => leafKeyOf(usage) === leafKeyOf(displayedTarget)
          )
        )
      );
    return form?.formKey;
  }, [displayedTarget, includePhraseComponents, groups]);
  const selectedEntryId = displayedTarget?.target_word_id;
  const selectedMeaningId = displayedTarget?.target_meaning_id;
  // 追加候选不改变选中路径，保持数组引用以免级联自动滚回选中行。
  const value = useMemo(
    () =>
      selectedEntryId && selectedFormKey && selectedMeaningId
        ? [selectedEntryId, selectedFormKey, selectedMeaningId]
        : undefined,
    [selectedEntryId, selectedFormKey, selectedMeaningId]
  );

  // 单选没有「反选」：已有关联的解除全靠这个入口，把该单词的关联整组清空。
  // 无候选/查询失败时也要出现——否则指向已下架目标的孤儿关联再也删不掉。
  const clearControl =
    selected && !readOnly ? (
      <Flex justify="flex-end">
        <Button
          onClick={() => onReplace([])}
          size="small"
          style={{ paddingInline: 0, height: "auto" }}
          type="link"
        >
          {t("panel_clear_link")}
        </Button>
      </Flex>
    ) : null;

  if (state.pending) {
    return (
      <Flex
        align="center"
        justify="center"
        gap="small"
        style={{ width: 360, padding: 16 }}
      >
        <Spin />
        <Typography.Text type="secondary">
          {t("panel_searching_the_lexicon_by_keyword")}
        </Typography.Text>
      </Flex>
    );
  }
  const reloadCandidates = () => {
    componentGeneration.current.active = false;
    componentGeneration.current = { active: true };
    componentPending.current.clear();
    setComponentResults({});
    setFailedComponent(undefined);
    state.reload();
  };
  const pagination = (
    <>
      {state.error ? (
        <Alert
          showIcon
          title={lexiconEditorMessageText(state.error, t)}
          type="warning"
        />
      ) : null}
      {state.stale || (state.error && !state.nextCursor) ? (
        <Button
          key="reload"
          aria-label={t("panel_reload")}
          size="small"
          onClick={reloadCandidates}
        >
          {t("panel_reload")}
        </Button>
      ) : state.nextCursor ? (
        <Button
          key="more"
          aria-label={
            state.error ? t("panel_retry_loading_more") : t("panel_load_more")
          }
          size="small"
          loading={state.loadingMore}
          onClick={state.loadMore}
        >
          {state.error ? t("panel_retry_loading_more") : t("panel_load_more")}
        </Button>
      ) : state.truncated ? (
        <Alert
          showIcon
          type="info"
          title={t(
            "panel_candidates_are_incomplete_this_service_does_not_support_loading_more_yet"
          )}
        />
      ) : null}
    </>
  );
  if (options.length === 0) {
    return (
      <Flex vertical gap="small">
        {clearControl}
        {!state.error && (
          <Empty
            description={
              state.nextCursor || state.truncated
                ? t("panel_no_linkable_entries_among_loaded_candidates")
                : t("panel_no_matching_entries_2")
            }
          />
        )}
        {pagination}
      </Flex>
    );
  }
  return (
    <Flex vertical gap="small">
      {clearControl}
      {failedComponent && (
        <Alert
          showIcon
          type="warning"
          title={t(
            "panel_could_not_load_component_form_meanings_existing_links_are_unaffected"
          )}
          action={
            <Button
              size="small"
              onClick={() => void loadComponent(failedComponent)}
            >
              {t("panel_try_again")}
            </Button>
          }
        />
      )}
      <Cascader.Panel<CascaderOptionNode>
        className="v3-component-usage-cascader"
        loadData={(path) => {
          const component = path.at(-1)?.component;
          if (component && !componentResults[component.key])
            void loadComponent(component);
        }}
        onChange={(_next, selectedOptions) => {
          if (readOnly) return;
          const leaf = selectedOptions.at(-1);
          const selection =
            selected &&
            leaf?.target &&
            leafKeyOf(selected) === leafKeyOf(leaf.target)
              ? selected
              : leaf?.target;
          onReplace(selection ? [selection] : [], leaf?.viaPhrase);
        }}
        options={options}
        value={value}
      />
      {pagination}
    </Flex>
  );
}
