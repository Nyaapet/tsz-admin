import { primaryRegionalVariant } from "@tsz/shared";
import type {
  AdminWordV3,
  CefrLevel,
  MeaningFormGroupBindingV3,
  Dialect,
  DialectModeV3,
  DraftFormsStepContentV3,
  FormsStepRepresentationV3,
  DraftMeaningsStepContentV3,
  DraftMeaningsStepContentWritableV3,
  EnglishTextV3,
  GrammarStructureV3,
  GrammarVariantV3,
  RichTextV3,
  RichTextVariantV3,
  SentenceTranslationBandV3,
  WordDefinitionV3,
  WordPosFormsV3,
  WordPosMeaningsWritableV3,
  WordRelationWritableV3,
  TranslationLanguageV3,
  WordSentenceTranslationV3
} from "@tsz/types";
import { expandFormContents } from "@tsz/shared";

/** 普通词义草稿只在引用尚未保存的结构或本词条读法时，才需要先保存词形。 */
export function meaningsRequireFormsSave(
  word: Pick<AdminWordV3, "id" | "forms">,
  content: DraftMeaningsStepContentWritableV3,
  forms: FormsStepRepresentationV3
): boolean {
  // 词性增删和排序由两步共用；只存词义会在回显时按旧词性重新铺出已删除的录入位。
  if (
    word.forms.pos.length !== forms.pos.length ||
    word.forms.pos.some((pos, index) => pos.pos_id !== forms.pos[index]?.pos_id)
  )
    return true;
  const savedForms = expandFormContents(word.forms);
  const draftForms = expandFormContents(forms);
  const referencesOwnDraft = (link: {
    target_word_id: string;
    target_publication_id?: string;
    target_pos_id: string;
    target_form_id: string;
    target_base_form_id?: string;
  }) => {
    if (link.target_word_id !== word.id || link.target_publication_id)
      return false;
    return [link.target_form_id, link.target_base_form_id].some((id) => {
      if (!id) return false;
      const formIn = (value: DraftFormsStepContentV3) =>
        value.pos
          .find((pos) => pos.pos_id === link.target_pos_id)
          ?.forms.find((form) => form.id === id);
      return (
        JSON.stringify(formIn(savedForms)) !==
        JSON.stringify(formIn(draftForms))
      );
    });
  };
  for (const pos of content.pos) {
    const savedPos = word.forms.pos.find((row) => row.pos_id === pos.pos_id);
    if (!savedPos) return true;
    if (
      pos.grammar_structures.some((grammar) =>
        grammar.variants.some((variant) =>
          variant.form_links?.some(referencesOwnDraft)
        )
      )
    )
      return true;
    for (const meaning of pos.meanings) {
      if (
        boundFormGroupIds(meaning).some(
          (id) =>
            !savedPos.form_groups.some(
              (group) => group.id === id && group.scope === "dedicated"
            )
        )
      )
        return true;
      const texts = [
        ...meaning.definitions.flatMap((definition) =>
          definition.definition_mode === "en_definition" ||
          definition.definition_mode === "en_sentence"
            ? [definition.content]
            : []
        ),
        ...meaning.sentences.map((sentence) => sentence.en_text)
      ];
      for (const text of texts) {
        const variants =
          text.mode === "unified"
            ? [text.common]
            : [text.uk, text.us].flatMap((slot) =>
                slot.state === "ready" ? [slot.variant] : []
              );
        if (
          variants.some(
            (variant) =>
              variant.text_links?.some(referencesOwnDraft) ||
              variant.reading_links?.some(referencesOwnDraft)
          )
        )
          return true;
      }
    }
  }
  return false;
}

export function definitionSummary(
  meaning: {
    definitions: readonly WordDefinitionV3[];
  },
  fallback = "待填写释义"
): string {
  const definition = meaning.definitions[0];
  if (!definition) return fallback;
  if (
    definition.definition_mode === "zh_definition" ||
    definition.definition_mode === "zh_sentence"
  ) {
    return definition.content.text.trim() || fallback;
  }
  return (
    editableEnglishText(definition.content as EnglishTextV3).find((row) =>
      row.text.trim()
    )?.text ?? fallback
  );
}

export interface RelationDisplaySnapshot {
  headword?: string;
  gloss?: string;
  target_status?: "draft" | "published" | "archived";
}

export type RelationDisplaySnapshots = Readonly<
  Record<string, RelationDisplaySnapshot>
>;

// 例句难度等级与译文风格无关，拿不到风格时一律落到中阶，与后端的默认档一致。
export const DEFAULT_SENTENCE_TRANSLATION_BAND: SentenceTranslationBandV3 =
  "balanced_fluency";

// 新建例句默认摆出的译文档位：初、中、高、高。高阶给两条是产品要的录入位，
// 后端自 20260907 的迁移起允许同句同档多条。
export const DEFAULT_SENTENCE_TRANSLATION_BANDS: readonly SentenceTranslationBandV3[] =
  ["word_for_word", "balanced_fluency", "adapted_creation", "adapted_creation"];

// 译文语言现阶段只有汉语；后端缺省也按汉语处理，这里显式写出来，
// 免得新建的译文行落到「服务端补默认值」这条隐式路径上。
export const DEFAULT_SENTENCE_TRANSLATION_LANGUAGE: TranslationLanguageV3 =
  "zh";

export function newSentenceTranslations(
  idFactory: () => string,
  language: TranslationLanguageV3 = DEFAULT_SENTENCE_TRANSLATION_LANGUAGE
): WordSentenceTranslationV3[] {
  return DEFAULT_SENTENCE_TRANSLATION_BANDS.map((band) => ({
    id: idFactory(),
    band,
    language,
    content: { version: 2, text: "", annotations: [] }
  }));
}

/**
 * 收尾提交前丢掉一个字都没填的译文行：默认摆四个框只是录入位，不是必填项。
 * 一条都没填时留下第一行，让后端照常报「请填写当前等级的中文译文」，
 * 而不是把例句提交成没有译文。
 */
export function dropEmptySentenceTranslations(
  content: DraftMeaningsStepContentWritableV3
): DraftMeaningsStepContentWritableV3 {
  return {
    ...content,
    pos: content.pos.map((pos) => ({
      ...pos,
      meanings: pos.meanings.map((meaning) => ({
        ...meaning,
        sentences: meaning.sentences.map((sentence) => {
          const rows = sentenceTranslationsV3(sentence);
          const filled = rows.filter((row) => row.content.text.trim() !== "");
          const kept = filled.length > 0 ? filled : rows.slice(0, 1);
          // 主译文别名必须跟着留下来的行走，否则 zh_text 会指向已删除的译文。
          const alias =
            kept.find((row) => row.id === sentence.zh_text_id) ?? kept[0]!;
          return {
            ...sentence,
            zh_translations: kept,
            zh_text_id: alias.id,
            zh_text: cloneRichText(alias.content)
          };
        })
      }))
    }))
  };
}

export function sentenceTranslationsV3(sentence: {
  level: string;
  zh_text_id: string;
  zh_text: RichTextV3;
  zh_translations?: WordSentenceTranslationV3[];
}): WordSentenceTranslationV3[] {
  const translations =
    sentence.zh_translations && sentence.zh_translations.length > 0
      ? sentence.zh_translations
      : [
          {
            id: sentence.zh_text_id,
            band: DEFAULT_SENTENCE_TRANSLATION_BAND,
            language: DEFAULT_SENTENCE_TRANSLATION_LANGUAGE,
            content: sentence.zh_text
          }
        ];
  // language 在 wire 上非必填：后端 2026-09-12 之前发布的历史快照原样返回、不带这个键。
  // 在这条读路径上一次性补齐，编辑器与发布快照预览就都不必各自兜底。
  return translations.map((translation) => ({
    id: translation.id,
    band: translation.band,
    language: translation.language ?? DEFAULT_SENTENCE_TRANSLATION_LANGUAGE,
    content: cloneRichText(translation.content)
  }));
}

export function relationDisplaySnapshots(
  canonical: DraftMeaningsStepContentV3
): RelationDisplaySnapshots {
  const snapshots: Record<string, RelationDisplaySnapshot> = {};
  for (const pos of canonical.pos) {
    for (const meaning of pos.meanings) {
      for (const relation of meaning.relations) {
        if (
          !relation.target_headword &&
          !relation.target_gloss &&
          !relation.target_status
        )
          continue;
        snapshots[relation.id] = {
          ...(relation.target_headword
            ? { headword: relation.target_headword }
            : {}),
          ...(relation.target_gloss ? { gloss: relation.target_gloss } : {}),
          ...(relation.target_status
            ? { target_status: relation.target_status }
            : {})
        };
      }
    }
  }
  return snapshots;
}

export interface EditableEnglishTextV3 {
  dialect: Dialect;
  variant_id: string;
  text: string;
}

function cloneRichText(value: RichTextV3): RichTextV3 {
  if (value.version === 1) {
    return {
      version: 1,
      text: value.text,
      spans: value.spans.map((span) => ({ ...span })),
      liaisons: [...value.liaisons]
    };
  }
  return {
    version: 2,
    text: value.text,
    annotations: value.annotations.map((annotation) => ({ ...annotation }))
  };
}

function cloneVariant(variant: RichTextVariantV3): RichTextVariantV3 {
  return {
    id: variant.id,
    origin: variant.origin,
    value: cloneRichText(variant.value),
    ...(variant.voice_profile !== undefined
      ? { voice_profile: structuredClone(variant.voice_profile) }
      : {}),
    ...(variant.audio_assets !== undefined
      ? { audio_assets: structuredClone(variant.audio_assets) }
      : {}),
    ...(variant.text_links !== undefined
      ? { text_links: structuredClone(variant.text_links) }
      : {}),
    ...(variant.reading_links !== undefined
      ? { reading_links: structuredClone(variant.reading_links) }
      : {})
  };
}

/** 去掉服务端生成的关联文案；旧后端不能接收新增字段。 */
export function prepareTextLinksForSave(
  content: DraftMeaningsStepContentWritableV3,
  enabled: boolean
): DraftMeaningsStepContentWritableV3 {
  const next = structuredClone(content);
  for (const pos of next.pos)
    for (const meaning of pos.meanings) {
      const texts = [
        ...meaning.definitions.flatMap((definition) =>
          definition.definition_mode === "en_definition" ||
          definition.definition_mode === "en_sentence"
            ? [definition.content]
            : []
        ),
        ...meaning.sentences.map((sentence) => sentence.en_text)
      ];
      for (const text of texts) {
        const variants =
          text.mode === "unified"
            ? [text.common]
            : [text.uk, text.us].flatMap((slot) =>
                slot.state === "ready" ? [slot.variant] : []
              );
        for (const variant of variants) {
          if (!enabled) {
            if (variant.text_links?.length)
              throw new Error(
                "当前后端不支持保存已有正文关联，请升级后端后重试"
              );
            delete variant.text_links;
            continue;
          }
          variant.text_links?.forEach((link) => {
            delete link.target_headword;
            delete link.target_gloss;
          });
        }
      }
    }
  return next;
}

function cloneEnglishText(value: EnglishTextV3): EnglishTextV3 {
  if (value.mode === "unified") {
    return { mode: "unified", common: cloneVariant(value.common) };
  }
  return {
    mode: "distinguish",
    source_dialect: value.source_dialect,
    uk:
      value.uk.state === "ready"
        ? { state: "ready", variant: cloneVariant(value.uk.variant) }
        : { state: "missing" },
    us:
      value.us.state === "ready"
        ? { state: "ready", variant: cloneVariant(value.us.variant) }
        : { state: "missing" }
  };
}

function cloneDefinition(definition: WordDefinitionV3): WordDefinitionV3 {
  const common = {
    id: definition.id,
    level: definition.level,
    ...(definition.grammar_structure_id === undefined
      ? {}
      : { grammar_structure_id: definition.grammar_structure_id })
  };
  if (
    definition.definition_mode === "zh_definition" ||
    definition.definition_mode === "zh_sentence"
  ) {
    return {
      ...common,
      definition_mode: definition.definition_mode,
      content_id: definition.content_id,
      content: cloneRichText(definition.content)
    };
  }
  return {
    ...common,
    definition_mode: definition.definition_mode,
    content: cloneEnglishText(definition.content as EnglishTextV3)
  };
}

/**
 * Convert a canonical meanings response into the exact writable request shape.
 * Read-only association resolution and target display snapshots are deliberately
 * reconstructed away instead of being retained through object spread.
 */
/**
 * 发音配置与音频引用是正文的兄弟字段，重建变体时要一并带上（深拷贝）；
 * 缺省时不凭空生成键（旧后端 deny_unknown_fields）。合并英美两条时音频引用
 * 由调用方拼好传进来。
 */
function variantSidecars(
  variant: GrammarVariantV3,
  audioAssets: GrammarVariantV3["audio_assets"] = variant.audio_assets
): Pick<GrammarVariantV3, "voice_profile" | "audio_assets" | "form_links"> {
  return {
    ...(variant.form_links === undefined
      ? {}
      : { form_links: structuredClone(variant.form_links) }),
    ...(variant.voice_profile === undefined
      ? {}
      : { voice_profile: structuredClone(variant.voice_profile) }),
    ...(audioAssets === undefined
      ? {}
      : { audio_assets: structuredClone(audioAssets) })
  };
}

export function toWritableMeanings(
  canonical: DraftMeaningsStepContentV3
): DraftMeaningsStepContentWritableV3 {
  return {
    meaning_groups: canonical.meaning_groups.map((group) => ({
      id: group.id,
      name_zh: group.name_zh,
      name_en: group.name_en,
      ...(group.name_en_rich === undefined
        ? {}
        : { name_en_rich: structuredClone(group.name_en_rich) }),
      ...(group.voice_profile === undefined
        ? {}
        : { voice_profile: structuredClone(group.voice_profile) })
    })),
    pos: canonical.pos.map((pos) => ({
      pos_id: pos.pos_id,
      grammar_structures: pos.grammar_structures.map((structure) => ({
        id: structure.id,
        variants: structure.variants.map((variant) => ({
          id: variant.id,
          dialect: variant.dialect,
          content: cloneRichText(variant.content),
          ...variantSidecars(variant)
        }))
      })),
      meanings: pos.meanings.map((meaning) => ({
        id: meaning.id,
        sub_pos: meaning.sub_pos,
        level: meaning.level,
        ...(meaning.meaning_group_id === undefined
          ? {}
          : { meaning_group_id: meaning.meaning_group_id }),
        ...(meaning.form_group_ids === undefined
          ? {}
          : { form_group_ids: [...meaning.form_group_ids] }),
        ...(meaning.form_group_id === undefined
          ? {}
          : { form_group_id: meaning.form_group_id }),
        ...(meaning.frequency === undefined
          ? {}
          : { frequency: meaning.frequency }),
        depends_on_context: meaning.depends_on_context,
        // 释义级成分用词是后端 B1 起才返回的可选字段；逐字段重建时必须显式带上，
        // 否则草稿一进编辑器就丢、再保存一次就把后端清空。
        ...(meaning.component_usages === undefined
          ? {}
          : {
              component_usages: meaning.component_usages.map((usage) =>
                structuredClone(usage)
              )
            }),
        definitions: meaning.definitions.map(cloneDefinition),
        sentences: meaning.sentences.map((sentence) => ({
          id: sentence.id,
          level: sentence.level,
          en_text: cloneEnglishText(sentence.en_text),
          zh_text_id: sentence.zh_text_id,
          zh_text: cloneRichText(sentence.zh_text),
          zh_translations: sentenceTranslationsV3(sentence),
          links: sentence.links.map((link) => ({
            word_id: link.word_id,
            meaning_id: link.meaning_id,
            role: link.role
          }))
        })),
        relations: meaning.relations.map((relation) => {
          const hasTargetWord = Boolean(relation.target_word_id);
          const hasTargetMeaning = Boolean(relation.target_meaning_id);
          const bound = hasTargetWord && hasTargetMeaning;
          const pendingHeadword = relation.pending_target_headword?.trim();
          const pendingGloss = relation.pending_target_gloss?.trim();
          if (
            hasTargetWord !== hasTargetMeaning ||
            (bound && (Boolean(pendingHeadword) || Boolean(pendingGloss))) ||
            (!bound && !pendingHeadword) ||
            (!bound && Boolean(relation.target_status))
          ) {
            throw new Error(`invalid relation target shape: ${relation.id}`);
          }
          return {
            id: relation.id,
            relation: relation.relation,
            ...(bound
              ? {
                  target_word_id: relation.target_word_id,
                  target_meaning_id: relation.target_meaning_id
                }
              : {
                  ...(pendingHeadword
                    ? { pending_target_headword: pendingHeadword }
                    : {}),
                  ...(pendingHeadword && pendingGloss
                    ? { pending_target_gloss: pendingGloss }
                    : {})
                }),
            score: relation.score
          };
        })
      }))
    }))
  };
}

/** 词性拼写模式决定语法结构的方言形态：distinguish → uk/us 双条，否则单条 common。 */
function grammarVariantDialects(
  spellingMode: DialectModeV3
): readonly Dialect[] {
  return spellingMode === "distinguish" ? ["uk", "us"] : ["common"];
}

/** 语法结构挂在词性上不分组：本词性任一变化组区分英美拼写，就按区分出英 / 美两条。 */
function posSpellingMode(pos: WordPosFormsV3): DialectModeV3 {
  return pos.form_groups.some(
    (group) => group.dialect_rules.spelling_mode === "distinguish"
  )
    ? "distinguish"
    : "unified";
}

export function spellingModeForPos(
  forms: DraftFormsStepContentV3 | undefined,
  posId: string
): DialectModeV3 {
  const pos = forms?.pos.find((item) => item.pos_id === posId);
  return pos ? posSpellingMode(pos) : "unified";
}

/**
 * 变化组的展示名「第 N 组 · 原形拼写」，N 按本词性变化组顺序。原形取组内首个原形，
 * 英美拼写不同时并列；词义步选组与预览都用它，Job 与 job 才分得开。
 */
export function formGroupLabel(
  pos: WordPosFormsV3,
  groupId: string,
  format = (index: number, spelling: string) =>
    `第 ${index} 组 · ${spelling || "未填写原形"}`
): string | undefined {
  const index = pos.form_groups.findIndex((group) => group.id === groupId);
  if (index < 0) return undefined;
  const base = pos.form_groups[index]!.members.map((member) =>
    pos.forms.find((form) => form.id === member.form_id)
  ).find((form) => form?.form_type === "base");
  const spellings = !base
    ? []
    : base.regional_variants.mode === "common"
      ? [base.regional_variants.common.spelling]
      : [
          primaryRegionalVariant(base.regional_variants, "uk").spelling,
          primaryRegionalVariant(base.regional_variants, "us").spelling
        ];
  const spelling = [
    ...new Set(spellings.map((value) => value.trim()).filter(Boolean))
  ].join(" / ");
  return format(index + 1, spelling);
}

export function boundFormGroupIds(meaning: {
  form_group_id?: string;
  form_group_ids?: readonly string[];
}): readonly string[] {
  return (
    meaning.form_group_ids ??
    (meaning.form_group_id ? [meaning.form_group_id] : [])
  );
}

export function setFormGroupBindings(
  meaning: { form_group_id?: string; form_group_ids?: string[] },
  ids: readonly string[]
) {
  delete meaning.form_group_id;
  meaning.form_group_ids = [...new Set(ids)].sort();
}

export function formGroupBindingPatches(
  meanings: DraftMeaningsStepContentWritableV3,
  saved: DraftMeaningsStepContentV3
): MeaningFormGroupBindingV3[] {
  return saved.pos
    .flatMap((pos) => {
      const local = meanings.pos.find((item) => item.pos_id === pos.pos_id);
      return pos.meanings.flatMap((meaning) => {
        const next = local?.meanings.find((item) => item.id === meaning.id);
        return next &&
          JSON.stringify([...boundFormGroupIds(next)].sort()) !==
            JSON.stringify([...boundFormGroupIds(meaning)].sort())
          ? [
              {
                meaning_id: meaning.id,
                ...(next.form_group_ids !== undefined
                  ? { form_group_ids: [...next.form_group_ids] }
                  : next.form_group_id
                    ? { form_group_id: next.form_group_id }
                    : {})
              }
            ]
          : [];
      });
    })
    .sort((a, b) => a.meaning_id.localeCompare(b.meaning_id));
}

export function syncFormGroupBindings(
  meanings: DraftMeaningsStepContentWritableV3,
  saved: DraftMeaningsStepContentV3
): DraftMeaningsStepContentWritableV3 {
  const next = structuredClone(meanings);
  for (const pos of next.pos) {
    const source = saved.pos.find((item) => item.pos_id === pos.pos_id);
    for (const meaning of pos.meanings) {
      const binding = source?.meanings.find((item) => item.id === meaning.id);
      if (!binding) continue;
      if (binding.form_group_ids !== undefined)
        meaning.form_group_ids = [...binding.form_group_ids];
      else delete meaning.form_group_ids;
      if (binding.form_group_id) meaning.form_group_id = binding.form_group_id;
      else delete meaning.form_group_id;
    }
  }
  return next;
}

/** 绑定变更也能从词形页保存；不把其他未保存的词义编辑误判为绑定变更。 */
export function formGroupBindingsChanged(
  left: Pick<
    DraftMeaningsStepContentV3 | DraftMeaningsStepContentWritableV3,
    "pos"
  >,
  right: Pick<
    DraftMeaningsStepContentV3 | DraftMeaningsStepContentWritableV3,
    "pos"
  >
): boolean {
  const bindings = (
    value: Pick<
      DraftMeaningsStepContentV3 | DraftMeaningsStepContentWritableV3,
      "pos"
    >
  ) =>
    value.pos
      .flatMap((pos) =>
        pos.meanings.flatMap((meaning) =>
          boundFormGroupIds(meaning).map(
            (id) => `${pos.pos_id}:${meaning.id}:${id}`
          )
        )
      )
      .sort();
  return JSON.stringify(bindings(left)) !== JSON.stringify(bindings(right));
}

/** 每个变化组被多少条词义绑定；第 2 步组卡片据此提示影响面。 */
export function countFormGroupBindings(
  meanings: Pick<DraftMeaningsStepContentWritableV3, "pos">
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pos of meanings.pos) {
    for (const meaning of pos.meanings) {
      for (const id of boundFormGroupIds(meaning)) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export function newGrammarStructure(
  idFactory: () => string,
  spellingMode: DialectModeV3
): GrammarStructureV3 {
  return {
    id: idFactory(),
    variants: grammarVariantDialects(spellingMode).map((dialect) => ({
      id: idFactory(),
      dialect,
      content: { version: 2, text: "", annotations: [] }
    }))
  };
}

function createDefaultPosMeanings(
  posId: string,
  meaningGroupId: string,
  spellingMode: DialectModeV3,
  idFactory: () => string
): WordPosMeaningsWritableV3 {
  const meaningId = idFactory();
  return {
    pos_id: posId,
    grammar_structures: [newGrammarStructure(idFactory, spellingMode)],
    meanings: [
      {
        id: meaningId,
        sub_pos: "",
        level: DEFAULT_MEANING_LEVEL,
        meaning_group_id: meaningGroupId,
        depends_on_context: false,
        // 自动播种的这条词义也按等级铺好默认释义行，和手动「添加词义」一致。
        definitions: defaultDefinitions(DEFAULT_MEANING_LEVEL, idFactory),
        sentences: [],
        relations: []
      }
    ]
  };
}

/** 一条待生成的释义行：正文与语法结构留给录入者填。 */
export type DefinitionPlanV3 = {
  language: "zh" | "en";
  level: string;
  style?: "definition" | "sentence";
};

export function newDefinition(
  idFactory: () => string,
  plan: DefinitionPlanV3 = { language: "zh", level: "A1" }
): WordDefinitionV3 {
  if (plan.language === "zh")
    return {
      id: idFactory(),
      level: plan.level,
      definition_mode:
        plan.style === "sentence" ? "zh_sentence" : "zh_definition",
      content_id: idFactory(),
      content: { version: 2, text: "", annotations: [] }
    };
  return {
    id: idFactory(),
    level: plan.level,
    definition_mode:
      plan.style === "sentence" ? "en_sentence" : "en_definition",
    content: {
      mode: "unified",
      common: {
        id: idFactory(),
        origin: "manual",
        value: { version: 2, text: "", annotations: [] }
      }
    }
  };
}

/**
 * 词义等级 → 默认释义语句（语言、释义等级与方式）。A1–B2 沿用数据整理矩阵，
 * C1、C2 按产品更新使用三条释义，包含整句释义。生成后录入者可自行增删。
 */
export const DEFAULT_DEFINITION_PLAN: Record<
  CefrLevel,
  readonly DefinitionPlanV3[]
> = {
  "Pre-A1": [{ language: "zh", level: "Pre-A1" }],
  A1: [
    { language: "zh", level: "A1" },
    { language: "en", level: "A2" },
    { language: "zh", level: "A2" },
    { language: "en", level: "B1" }
  ],
  A2: [
    { language: "zh", level: "A2" },
    { language: "en", level: "B1" },
    { language: "zh", level: "B1" },
    { language: "en", level: "B2" }
  ],
  B1: [
    { language: "zh", level: "B1" },
    { language: "en", level: "B1" },
    { language: "zh", level: "B2" },
    { language: "en", level: "B2" }
  ],
  B2: [
    { language: "zh", level: "B2" },
    { language: "en", level: "B2" },
    { language: "zh", level: "C1" }
  ],
  C1: [
    { language: "zh", level: "C1" },
    { language: "en", level: "C1", style: "sentence" },
    { language: "zh", level: "C2", style: "sentence" }
  ],
  C2: [
    { language: "zh", level: "C1" },
    { language: "zh", level: "C2", style: "sentence" },
    { language: "en", level: "C2", style: "sentence" }
  ]
};

/** 未收录的等级不预生成，交回「添加释义」手工录入，避免凭空猜数量。 */
export function defaultDefinitions(
  level: string,
  idFactory: () => string
): WordDefinitionV3[] {
  return (DEFAULT_DEFINITION_PLAN[level as CefrLevel] ?? []).map((plan) =>
    newDefinition(idFactory, plan)
  );
}

/** 自动播种与手动新增的词义都从这个等级起步。 */
export const DEFAULT_MEANING_LEVEL = "A1";

/** 新草稿默认摆够的语义区间录入位数量。 */
export const DEFAULT_MEANING_GROUP_SLOTS = 5;

/**
 * 新建的草稿先把语义区间摆够默认条数，录入者不用一条条点「添加语义区间」。
 * 已有的区间一律保留，多于默认条数也不删；名称留空，后端草稿保存不校验空名。
 */
export function fillDefaultMeaningGroups(
  meanings: DraftMeaningsStepContentWritableV3,
  idFactory: () => string
): DraftMeaningsStepContentWritableV3 {
  if (meanings.meaning_groups.length >= DEFAULT_MEANING_GROUP_SLOTS) {
    return meanings;
  }
  const meaning_groups = [...meanings.meaning_groups];
  while (meaning_groups.length < DEFAULT_MEANING_GROUP_SLOTS) {
    meaning_groups.push({ id: idFactory(), name_zh: "", name_en: "" });
  }
  return { ...meanings, meaning_groups };
}

/**
 * Adds the product defaults directly to a writable V3 draft. Meaning groups are
 * word-level and shared across POS: removing a POS never removes groups, and
 * a new POS reuses the first existing group instead of minting its own.
 */
export function ensureV3MeaningsForForms(
  wordId: string,
  forms: DraftFormsStepContentV3,
  meanings: DraftMeaningsStepContentWritableV3,
  idFactory: () => string,
  missingPosTemplates?: DraftMeaningsStepContentWritableV3
): DraftMeaningsStepContentWritableV3 {
  const formPosIds = new Set(forms.pos.map((pos) => pos.pos_id));
  const remainingPos = meanings.pos.filter((pos) => formPosIds.has(pos.pos_id));
  const removedPos = meanings.pos.filter((pos) => !formPosIds.has(pos.pos_id));
  const removedMeaningIds = new Set(
    removedPos.flatMap((pos) => pos.meanings.map((meaning) => meaning.id))
  );
  let crossReferencesChanged = false;
  const keptPos = remainingPos.map((pos) => {
    let posChanged = false;
    const meanings = pos.meanings.map((meaning) => {
      const relations = meaning.relations.filter(
        (relation) =>
          !(
            relation.target_word_id === wordId &&
            relation.target_meaning_id &&
            removedMeaningIds.has(relation.target_meaning_id)
          )
      );
      const sentences = meaning.sentences.map((sentence) => {
        const links = sentence.links.filter(
          (link) =>
            !(link.word_id === wordId && removedMeaningIds.has(link.meaning_id))
        );
        if (links.length === sentence.links.length) return sentence;
        posChanged = true;
        return { ...sentence, links };
      });
      if (
        relations.length === meaning.relations.length &&
        sentences.every(
          (sentence, index) => sentence === meaning.sentences[index]
        )
      ) {
        return meaning;
      }
      posChanged = true;
      return { ...meaning, relations, sentences };
    });
    if (!posChanged) return pos;
    crossReferencesChanged = true;
    return { ...pos, meanings };
  });
  let nextGroups = meanings.meaning_groups;
  let nextPos =
    removedPos.length === 0 && !crossReferencesChanged ? meanings.pos : keptPos;
  let changed = nextPos !== meanings.pos;
  const groupById = new Map(nextGroups.map((group) => [group.id, group]));
  const appendGroup = (
    group: DraftMeaningsStepContentWritableV3["meaning_groups"][number]
  ) => {
    if (nextGroups === meanings.meaning_groups) nextGroups = [...nextGroups];
    nextGroups.push(group);
    groupById.set(group.id, group);
    changed = true;
  };

  for (const pos of nextPos) {
    for (const meaning of pos.meanings) {
      if (
        meaning.meaning_group_id &&
        !groupById.has(meaning.meaning_group_id)
      ) {
        appendGroup({ id: meaning.meaning_group_id, name_zh: "", name_en: "" });
      }
    }
  }

  const spellingModeByPos = new Map(
    forms.pos.map((pos) => [pos.pos_id, posSpellingMode(pos)] as const)
  );
  const existingPosIds = new Set(nextPos.map((pos) => pos.pos_id));
  const missingPosIds: string[] = [];
  for (const pos of forms.pos) {
    if (existingPosIds.has(pos.pos_id)) continue;
    existingPosIds.add(pos.pos_id);
    missingPosIds.push(pos.pos_id);
  }
  for (const posId of missingPosIds) {
    const templateGroups = missingPosTemplates?.meaning_groups ?? [];
    const template = missingPosTemplates?.pos.find(
      (candidate) => candidate.pos_id === posId
    );
    if (template) {
      const templateGroupIds = new Set(
        template.meanings.flatMap((meaning) =>
          meaning.meaning_group_id ? [meaning.meaning_group_id] : []
        )
      );
      for (const group of templateGroups) {
        if (templateGroupIds.has(group.id) && !groupById.has(group.id)) {
          appendGroup(group);
        }
      }
      if (nextPos === meanings.pos) nextPos = [...nextPos];
      nextPos.push(template);
      changed = true;
      continue;
    }
    let meaningGroupId = nextGroups[0]?.id;
    if (!meaningGroupId) {
      const meaningGroup = { id: idFactory(), name_zh: "", name_en: "" };
      appendGroup(meaningGroup);
      meaningGroupId = meaningGroup.id;
    }
    if (nextPos === meanings.pos) nextPos = [...nextPos];
    nextPos.push(
      createDefaultPosMeanings(
        posId,
        meaningGroupId,
        spellingModeByPos.get(posId) ?? "unified",
        idFactory
      )
    );
    changed = true;
  }

  // 语法结构方言形态跟随词性拼写模式双向归一（对齐 forms 侧 applyDialectRules）：
  // distinguish 把单条 common 拆成 uk/us 双条（文本复制），unified 把 uk/us 合回
  // 单条 common；两侧内容或配置不同时保留原值，交由用户显式选择。
  // 转换一律旧节点退场换新 ID：text_variant 的 node_role 编入方言，原 ID 换方言
  // 会被后端 422 拒。missingPosTemplates 里同 ID 结构若已是目标形态则直接复用其
  // variants，让 draft 与 clean 两次装配产出相同节点 ID，不产生虚假脏标记。
  const templateGrammarById = new Map(
    (missingPosTemplates?.pos ?? []).flatMap((pos) =>
      pos.grammar_structures.map((grammar) => [grammar.id, grammar] as const)
    )
  );
  for (const [posIndex, pos] of nextPos.entries()) {
    const spellingMode = spellingModeByPos.get(pos.pos_id);
    if (spellingMode === undefined) continue;
    let currentPos = pos;
    for (const [grammarIndex, grammar] of pos.grammar_structures.entries()) {
      const variants = normalizeGrammarVariants(
        grammar,
        spellingMode,
        templateGrammarById.get(grammar.id),
        idFactory
      );
      if (!variants) continue;
      if (currentPos === pos) {
        currentPos = {
          ...pos,
          grammar_structures: [...pos.grammar_structures]
        };
      }
      currentPos.grammar_structures[grammarIndex] = { ...grammar, variants };
    }
    if (currentPos !== pos) {
      if (nextPos === meanings.pos) nextPos = [...nextPos];
      nextPos[posIndex] = currentPos;
      changed = true;
    }
  }

  return changed ? { meaning_groups: nextGroups, pos: nextPos } : meanings;
}

function variantDialectsMatch(
  variants: readonly GrammarStructureV3["variants"][number][],
  dialects: readonly Dialect[]
) {
  return (
    variants.length === dialects.length &&
    dialects.every((dialect) =>
      variants.some((variant) => variant.dialect === dialect)
    )
  );
}

function grammarVariantEmpty(row: GrammarVariantV3): boolean {
  return (
    !row.content.text.trim() &&
    (row.content.version === 2
      ? row.content.annotations.length === 0
      : row.content.spans.length === 0 && row.content.liaisons.length === 0) &&
    !row.voice_profile &&
    !row.form_links?.length &&
    !row.audio_assets?.length
  );
}

export function grammarMergeRequiresChoice(
  grammar: GrammarStructureV3
): boolean {
  const uk = grammar.variants.find((row) => row.dialect === "uk");
  const us = grammar.variants.find((row) => row.dialect === "us");
  if (grammar.variants.length !== 2 || !uk || !us) return false;
  if (grammarVariantEmpty(uk) || grammarVariantEmpty(us)) return false;
  const value = (row: GrammarVariantV3) =>
    JSON.stringify({
      content: row.content,
      voice_profile: row.voice_profile ?? null,
      form_links: row.form_links ?? []
    });
  return value(uk) !== value(us);
}

export function mergeGrammarVariants(
  grammar: GrammarStructureV3,
  side: "uk" | "us",
  idFactory: () => string
): GrammarStructureV3 {
  const source = grammar.variants.find((row) => row.dialect === side)!;
  return {
    ...grammar,
    variants: [
      {
        id: idFactory(),
        dialect: "common",
        content: cloneRichText(source.content),
        ...variantSidecars(source)
      }
    ]
  };
}

/**
 * 返回归一后的 variants；形态已符合或属于无法安全转换的畸形（交给发布校验兜底）
 * 时返回 undefined 表示不动。
 *
 * template 只复用节点 ID，内容一律取自被归一结构自身——若把 template 的内容
 * 一并带过来，clean 基线会吸收 draft 的未保存文本，脏比对失真后 canonical
 * 同步会把用户编辑静默冲掉。
 */
function normalizeGrammarVariants(
  grammar: GrammarStructureV3,
  spellingMode: DialectModeV3,
  template: GrammarStructureV3 | undefined,
  idFactory: () => string
): GrammarStructureV3["variants"] | undefined {
  const dialects = grammarVariantDialects(spellingMode);
  if (variantDialectsMatch(grammar.variants, dialects)) return undefined;
  const templateVariants =
    template && variantDialectsMatch(template.variants, dialects)
      ? template.variants
      : undefined;
  const variantId = (dialect: Dialect) =>
    templateVariants?.find((variant) => variant.dialect === dialect)?.id ??
    idFactory();
  if (spellingMode === "distinguish") {
    const only =
      grammar.variants.length === 1 ? grammar.variants[0] : undefined;
    if (!only || only.dialect !== "common") return undefined;
    // 音频按自己的归属语种分到英 / 美那一侧，一条都不丢
    return dialects.map((dialect) => ({
      id: variantId(dialect),
      dialect,
      content: structuredClone(only.content),
      ...variantSidecars(
        only,
        only.audio_assets?.filter(
          (asset) => asset.locale === (dialect === "uk" ? "en-GB" : "en-US")
        )
      )
    }));
  }
  const uk = grammar.variants.find((variant) => variant.dialect === "uk");
  const us = grammar.variants.find((variant) => variant.dialect === "us");
  if (grammar.variants.length !== 2 || !uk || !us) return undefined;
  if (grammarMergeRequiresChoice(grammar)) return undefined;
  const source = grammarVariantEmpty(uk) ? us : uk;
  // 合并时两侧音频都保留（英式在前）；超过单变体上限由面板的「已用」计数与发布校验兜底
  const audioAssets =
    uk.audio_assets === undefined && us.audio_assets === undefined
      ? undefined
      : [...(uk.audio_assets ?? []), ...(us.audio_assets ?? [])];
  return [
    {
      id: variantId("common"),
      dialect: "common",
      content: structuredClone(source.content),
      ...variantSidecars(source, audioAssets)
    }
  ];
}

export function replaceRichText(value: RichTextV3, text: string): RichTextV3 {
  const codepoints = [...text].length;
  if (value.version === 1) {
    return {
      version: 1,
      text,
      spans: value.spans
        .filter((span) => span.start < span.end && span.end <= codepoints)
        .map((span) => ({ ...span })),
      liaisons: value.liaisons.filter(
        (liaison) => liaison >= 0 && liaison + 2 <= codepoints
      )
    };
  }
  return {
    version: 2,
    text,
    annotations: value.annotations
      .filter((annotation) =>
        annotation.type === "pause"
          ? annotation.at >= 0 && annotation.at <= codepoints
          : annotation.start < annotation.end && annotation.end <= codepoints
      )
      .map((annotation) => ({ ...annotation }))
  };
}

export function editableEnglishText(
  value: EnglishTextV3
): EditableEnglishTextV3[] {
  if (value.mode === "unified") {
    return [
      {
        dialect: "common",
        variant_id: value.common.id,
        text: value.common.value.text
      }
    ];
  }
  return (["uk", "us"] as const).flatMap((dialect) => {
    const slot = value[dialect];
    return slot.state === "ready"
      ? [
          {
            dialect,
            variant_id: slot.variant.id,
            text: slot.variant.value.text
          }
        ]
      : [];
  });
}

/**
 * 旧后端（capabilities.meaning_component_usages 缺失）对 meaning 上的未知字段会 400：
 * 发送前把释义级成分用词整段剥掉，其余内容原样。
 */
/**
 * 「点了添加但什么都没填」的关联词行不发给后端。
 *
 * 库里的 `lexicon_relations_target_shape_check` 要求每行要么绑定了目标、要么带待建词面，
 * 空行一条都存不下；照原样发过去，后端会把整次保存判成 422，用户连草稿都存不了。
 *
 * 判定取最严：只有目标、词面、词义全空才算空行。只填了词义的行留着发出去，
 * 让后端报「文本注释必须跟随关联词文本」，而不是在这里把人家敲的字悄悄吞掉。
 */
export function stripBlankRelations(
  content: DraftMeaningsStepContentWritableV3
): DraftMeaningsStepContentWritableV3 {
  const isBlank = (relation: WordRelationWritableV3) =>
    !relation.target_word_id &&
    !relation.pending_target_headword?.trim() &&
    !relation.pending_target_gloss?.trim();
  if (
    !content.pos.some((pos) =>
      pos.meanings.some((meaning) => meaning.relations.some(isBlank))
    )
  ) {
    return content;
  }
  return {
    ...content,
    pos: content.pos.map((pos) => ({
      ...pos,
      meanings: pos.meanings.map((meaning) => ({
        ...meaning,
        relations: meaning.relations.filter((relation) => !isBlank(relation))
      }))
    }))
  };
}

export function stripMeaningComponentUsages(
  content: DraftMeaningsStepContentWritableV3
): DraftMeaningsStepContentWritableV3 {
  if (
    !content.pos.some((pos) =>
      pos.meanings.some((meaning) => meaning.component_usages !== undefined)
    )
  ) {
    return content;
  }
  return {
    ...content,
    pos: content.pos.map((pos) => ({
      ...pos,
      meanings: pos.meanings.map((meaning) => {
        const { component_usages: _dropped, ...rest } = meaning;
        return rest;
      })
    }))
  };
}
