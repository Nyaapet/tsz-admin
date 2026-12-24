import type { EntryState } from "@tsz/api-client";
import type {
  NextDraft,
  NextEntry,
  NextPublicationPreviewWithReadiness,
  NextPublicationState,
  NextSentence
} from "@tsz/types";
import type { StatusIntent } from "./entryStatus";
import { inspectionMessages } from "./inspectionMessages";
import { clipStudioText, unquoteTerm } from "./text";

export const inspectionSkills = {
  diagnose: {
    command: "/diagnose",
    names: ["诊断", "词条诊断", "診斷"],
    label: "diagnose",
    hint: "diagnoseHint"
  },
  review: {
    command: "/review",
    names: ["审查", "内容审查", "審查"],
    label: "reviewContent",
    hint: "reviewHint"
  },
  diff: {
    command: "/diff",
    names: ["对比", "版本对比", "對比"],
    label: "diffVersions",
    hint: "diffHint"
  },
  check: {
    command: "/check",
    names: ["发布检查", "检查发布", "發布檢查"],
    label: "checkPublication",
    hint: "checkHint"
  }
} as const;
export type InspectionKind = keyof typeof inspectionSkills;
type Message = keyof typeof inspectionMessages;
export type Finding = {
  key: Message;
  index?: number;
  detail?: string;
  readiness?: Message;
  before?: string;
  after?: string;
};
export type Inspection = {
  kind: InspectionKind;
  summary: Message;
  items: Finding[];
  draft?: number;
  published?: number;
  meanings?: number;
  definitions?: number;
  examples?: number;
};
type Reads = {
  get: (id: string) => Promise<NextEntry>;
  publication: (id: string) => Promise<NextPublicationState>;
  entryStates: (
    ids: string[],
    sentences?: boolean
  ) => Promise<EntryState[] | undefined>;
  publicationPreview: (
    id: string,
    input: {
      base_revision: number;
      base_lifecycle_revision: number;
      poll_only: true;
    }
  ) => Promise<NextPublicationPreviewWithReadiness>;
};
export class InspectionChanged extends Error {
  constructor() {
    super("Entry changed during inspection");
  }
}

export function inspectionIntent(
  input: string,
  forced?: InspectionKind
): StatusIntent | undefined {
  const q = input.trim().replace(/[？?！!。]+$/, "");
  if (!forced && q.startsWith("/")) {
    const key = (Object.keys(inspectionSkills) as InspectionKind[]).find(
      (k) =>
        inspectionSkills[k].command === q.split(/\s/, 1)[0]?.toLowerCase() ||
        inspectionSkills[k].names.some((n) => "/" + n === q.split(/\s/, 1)[0])
    );
    return key ? inspectionIntent(q.replace(/^\/\S+\s*/, ""), key) : undefined;
  }
  if (!forced) {
    const key = (Object.keys(inspectionSkills) as InspectionKind[]).find(
      (k) =>
        inspectionSkills[k].names.some((name) => name === q) ||
        inspectionMessages[inspectionSkills[k].label].some((name) => name === q)
    );
    if (key) return { inspect: key };
  }
  if (
    !forced &&
    (!q ||
      q.length > 250 ||
      /[\r\n]|^(?:如何|怎么使用)|(?:网络问题|工作台版本|聊天记录|你的版本|系统版本|软件版本|什么意思|是什么意思|怎么用|如何使用|有何作用|有什么用|模板|规则|翻译成|改成|生成|帮我发布|不要检查|不需要检查)/.test(
        q
      ))
  )
    return;
  let inspect = forced;
  if (!inspect) {
    if (
      /发不了|发布要求|发布检查|检查(?:一下)?发布|能(?:不能|否|不|够|直接|正常)?发布|可以发布|不能发布|无法发布|发布(?:不了|失败|阻塞|条件|卡在|未通过)|为什么.{0,10}(?:没|不|未)发布|发布前.{0,10}(?:缺|检查)|能上线|可以上线|配音准备好/.test(
        q
      )
    )
      inspect = "check";
    else if (
      /版本对比|对比版本|(?:版本|草稿|发布版).{0,8}(?:差在哪|差了什么)|版本差异|改了什么|改了哪些|有哪些改动|相比.{0,14}(?:改|变)|(?:草稿|发布版|已发布|版本|v\d+).*(?:区别|差异|差别|不同|变化|改动)|(?:比较|对比).*(?:草稿|发布|版本|v\d+)/i.test(
        q
      )
    )
      inspect = "diff";
    else if (
      /(?:审查|审核|检查|核对|评估|校对).{0,32}(?:内容|质量|释义|例句|译词|翻译|用法|词义)|(?:释义|例句|词义|译词).{0,6}(?:准确吗|有问题吗|自然吗|合适吗|对不对|有没有问题|怎么样)|内容审查|(?:审查|校对)(?:一下)?\s*(?:[a-z]+|这个词条)$/i.test(
        q
      )
    )
      inspect = "review";
    else if (
      /词条.{0,5}(?:有什么问题|有问题吗)|诊断|还?缺(?:少什么|什么|哪些|了什么|了哪些)|缺失项|不完整|完整(?:性|吗|了没)|哪里没填|哪里没写|哪些.{0,10}(?:没填|未填|没完善|未完善|没有完善|没有填)|(?:检查|看看)(?:一下)?(?:这个|该)?词条$/.test(
        q
      )
    )
      inspect = "diagnose";
  }
  if (!inspect) return;
  // Match quoted spans before version tokens. A single quote inside
  // don't is punctuation, not the beginning of an enclosing pair.
  const revisions: number[] = [];
  const versionRoles: NonNullable<StatusIntent["versionRoles"]> = [];
  const quotedTerm =
    /「[^」]*」|“[^”]*”|《[^》]*》|"[^"]*"|‘[^’]*’|(?:^|[^a-z0-9])'[^']*'(?=[^a-z0-9]|$)/;
  const version =
    /(?:(?:的\s*)?(已发布版本?|发布版本?|线上版本?|草稿(?:版本?)?|版本)\s*)?\bv\s*(\d+)\b/gi;
  const connector =
    /\s*(?:(?:和|与|以及|、|[,，/]|vs\.?|至|到|对比|比较|[-~])\s*)?/;
  const span =
    version.source + "(?:" + connector.source + version.source + ")*";
  const targetText = q.replace(
    new RegExp(quotedTerm.source + "|(" + span + ")", "gi"),
    (token, ...args: unknown[]) => {
      if (!args[0]) return token;
      const found = Array.from(token.matchAll(version));
      // Keep every explicitly joined version for checks as well as diffs.
      // In “V8 草稿 v9” there is no joiner or preceding headword, so the
      // unlabelled first token is itself the headword.
      let head = "";
      const first = found[0]!;
      if (!first[1]) {
        const offset = args.at(-2) as number;
        const before = q.slice(0, offset).trimEnd();
        const qualified = /[a-z0-9」”》"’'](?:\s*的)?$/i.test(before);
        const after = q.slice(offset + token.length).trimStart();
        // A list ending in an English phrase (V8, V8 engine) belongs to
        // the picker. Removing its prefix would silently target “engine”.
        if (
          /^[a-z]/i.test(after) &&
          (found.length === 1 || (inspect !== "diff" && !found.at(-1)?.[1]))
        )
          return token;
        if (found.length === 1) {
          if (
            !qualified &&
            inspect !== "diff" &&
            !/^(?:能|能否|是否|可以|已|还|可)发布/.test(after)
          )
            return token;
        } else if (
          !qualified &&
          (found[1]?.[1] || (inspect !== "diff" && first[0].startsWith("V"))) &&
          !token.slice(first[0].length, found[1]!.index).trim()
        ) {
          head = first[0];
          found.shift();
        }
      }
      for (const [, label, digits] of found) {
        const value = Number(digits);
        revisions.push(value);
        if (label && label !== "版本")
          versionRoles.push({
            role: label.startsWith("草稿") ? "draft" : "published",
            version: value
          });
      }
      return head + " ";
    }
  );
  const constraint = {
    ...(revisions.length ? { versions: revisions } : {}),
    ...(versionRoles.length ? { versionRoles } : {})
  };
  if (forced && q) {
    const head = unquoteTerm(targetText);
    const list = head
      .split(/[,、，;；\n]|(?:以及|和|与)/)
      .map(unquoteTerm)
      .filter(Boolean);
    if (list.length !== 1)
      return {
        inspect,
        ...constraint,
        choose: true,
        ...(list.length ? { words: list } : {})
      };
    return { inspect, ...constraint, word: list[0] };
  }
  // Only remove AI in the agent position (e.g. 请 AI 检查). After 对 or
  // another word it is part of the requested headword, as in generative AI.
  const bare = targetText
    .replace(
      /(^|请|让|用|帮我|麻烦|通过|由|交给)\s*AI\b\s*(?=审查|审核|分析|检查|核对|诊断|校对)/i,
      "$1"
    )
    .replace(
      /(^|[^\p{Script=Latin}\p{N}])(?:第\s*)?\d+\s*(?:个|条|项)?\s*(?=词义|释义|例句|译词)/gu,
      "$1 "
    );
  const names = bare.match(
    /[0-9\p{Script=Latin}][\p{Script=Latin}\p{M}0-9'’.+\-]*(?: +[0-9\p{Script=Latin}][\p{Script=Latin}\p{M}0-9'’.+\-]*)*/gu
  );
  const quoted = bare.match(/[“「"《]([^”」"》]+)[”」"》]/)?.[1];
  const word = quoted ?? (names?.length === 1 ? names[0] : undefined);
  return {
    inspect,
    ...(word ? { word } : {}),
    ...((names?.length ?? 0) > 1 || /这些|全部|所有/.test(q)
      ? { choose: true, ...(names?.length ? { words: names } : {}) }
      : {}),
    ...constraint
  };
}

function variants(d: NextDraft) {
  return (d.form_editor?.contents ?? []).flatMap((content) => {
    const v = content.regional_variants;
    return v.mode === "common"
      ? [v.common]
      : v.mode === "uk_us"
        ? [v.uk, v.us]
        : [...v.uk, ...v.us];
  });
}
function counts(entry: NextEntry) {
  return {
    draft: entry.revision,
    meanings: entry.draft.meanings.length,
    definitions: entry.draft.meanings.reduce(
      (n, s) => n + s.definitions.length,
      0
    ),
    examples: entry.sentence_resources?.length
  };
}
function duplicate(texts: string[]) {
  const clean = texts
    .map((s) => s.trim().toLowerCase().replace(/\s+/gu, " "))
    .filter(Boolean);
  return new Set(clean).size !== clean.length;
}

function inspectDraft(
  entry: NextEntry,
  kind: "diagnose" | "review",
  medium: string
): Inspection {
  const d = entry.draft;
  const items: Finding[] = [];
  const positions = d.form_editor?.pos ?? [];
  const groups = d.meaning_groups ?? [];
  const resources = new Map(
    entry.sentence_resources?.map((row) => [row.id, row])
  );
  if (!d.meanings.length) items.push({ key: "needFirstMeaning" });
  if (kind === "diagnose") {
    if (!positions.length) items.push({ key: "needForms" });
    for (const p of positions)
      if (!p.forms.some((f) => f.form_type === "base"))
        items.push({ key: "needBase", detail: p.pos });
    for (const group of groups)
      if (!group.name_en.trim() || !group.name_zh.trim())
        items.push({
          key: "needGroupName",
          detail: group.name_zh || group.name_en
        });
    for (const variant of variants(d)) {
      if (!variant.spelling.trim()) items.push({ key: "needSpelling" });
      if (
        !variant.pronunciations.length ||
        variant.pronunciations.some(
          (row) =>
            !row.dict_phonetic.trim() || !row.actual_pron.trim() || !row.style
        )
      )
        items.push({ key: "needPronunciation", detail: variant.spelling });
    }
  }
  if (!entry.sentence_resources) items.push({ key: "hiddenExamples" });
  d.meanings.forEach((s, i) => {
    const index = i + 1;
    if (kind === "diagnose") {
      if (
        !s.part_of_speech ||
        !positions.some((p) => p.pos === s.part_of_speech)
      )
        items.push({ key: "needPart", index });
      if (!s.level) items.push({ key: "needLevel", index });
      if (!groups.some((g) => g.id === s.meaning_group_id))
        items.push({ key: "needGroup", index });
      if (s.definitions.some((v) => !v.level))
        items.push({ key: "needDefinitionLevel", index });
    }
    const missing = (
      entry.target_language === "en"
        ? ["en-GB", "en-US"]
        : [entry.target_language]
    ).filter(
      (locale) =>
        !s.definitions.some(
          (v) =>
            (v.locale === locale || v.locale === entry.target_language) &&
            v.text.trim()
        )
    );
    if (missing.length)
      items.push({ key: "needDefinition", index, detail: missing.join(" / ") });
    const translated = [...s.definitions, ...s.equivalents].some(
      (v) => v.locale === medium && v.text.trim()
    );
    if (!translated && !s.no_equivalents?.includes(medium))
      items.push({ key: "needMeaning", index, detail: medium });
    if (kind === "review") {
      if (duplicate(s.definitions.map((v) => v.locale + " " + v.text.trim())))
        items.push({ key: "duplicateDefinition", index });
      if (duplicate(s.equivalents.map((v) => v.locale + " " + v.text.trim())))
        items.push({ key: "duplicateEquivalent", index });
      if (
        s.no_equivalents?.includes(medium) &&
        s.equivalents.some((v) => v.locale === medium)
      )
        items.push({ key: "conflictingMeaning", index });
    }
    if (!entry.sentence_resources) return;
    const ids = s.sentence_ids ?? [];
    if (!ids.length) items.push({ key: "needExample", index });
    const texts: string[] = [];
    for (const id of ids) {
      const sentence = resources.get(id);
      if (!sentence?.draft.variants.length) {
        items.push({ key: "missingExample", index });
        continue;
      }
      for (const v of sentence.draft.variants) {
        texts.push(v.locale + " " + v.content.text);
        if (
          !v.translations.some(
            (x) => x.locale === medium && x.content.text.trim()
          )
        )
          items.push({ key: "needTranslation", index, detail: v.content.text });
      }
    }
    if (kind === "review" && duplicate(texts))
      items.push({ key: "duplicateExample", index });
  });
  return {
    kind,
    summary: items.some((x) => x.key !== "hiddenExamples")
      ? "inspectFindings"
      : "inspectClear",
    items,
    ...counts(entry)
  };
}

// Only text that the operator can see is eligible for an explicitly confirmed review.
export function reviewText(
  entry: NextEntry,
  labels = {
    meaning: "词义",
    definition: "释义",
    equivalent: "译词",
    example: "例句",
    translation: "翻译",
    unavailable: "未提供例句资源，不评价例句和翻译，也不推断是否存在。"
  }
) {
  const byId = new Map(entry.sentence_resources?.map((row) => [row.id, row]));
  const lines = [entry.draft.headword];
  if (!entry.sentence_resources) lines.push(labels.unavailable);
  let length = 0;
  for (const [i, s] of entry.draft.meanings.entries()) {
    lines.push(
      "",
      [labels.meaning + " " + (i + 1), s.part_of_speech, s.level]
        .filter(Boolean)
        .join(" · ")
    );
    for (const def of s.definitions)
      lines.push(
        [labels.definition, def.locale, def.level, def.text]
          .filter(Boolean)
          .join(" · ")
      );
    for (const eq of s.equivalents)
      lines.push([labels.equivalent, eq.locale, eq.text].join(" · "));
    for (const id of s.sentence_ids ?? []) {
      const row = byId.get(id);
      if (!row) continue;
      for (const v of row.draft.variants) {
        lines.push(
          [labels.example, v.locale, v.level, v.content.text].join(" · ")
        );
        for (const tr of v.translations)
          lines.push(
            [labels.translation, tr.locale, tr.content.text].join(" · ")
          );
        length += v.content.text.length;
      }
      if (length > 12000) break;
    }
    if (length > 12000) break;
  }
  return lines.join("\n");
}

// Compare named pieces of editorial content by stable identities, not by array position or count.
function fields(d: NextDraft, examples: NextSentence[] | undefined) {
  const resources = new Map(examples?.map((row) => [row.id, row]));
  const rows = new Map<
    string,
    { key: Message; value: string; index?: number }
  >();
  function add(
    key: Message,
    id: string,
    values: (string | undefined | null)[],
    index?: number
  ) {
    rows.set(key + ":" + id, {
      key,
      value: values.filter(Boolean).join(" · "),
      index
    });
  }
  add("diffHead", "head", [d.headword]);
  for (const f of d.forms) add("diffForm", f.id, [f.locale, f.text]);
  for (const v of variants(d)) {
    add("diffForm", v.id, [v.spelling]);
    for (const pron of v.pronunciations)
      add("diffPronunciation", v.id + pron.id, [
        v.spelling,
        pron.dict_phonetic,
        pron.actual_pron,
        pron.style
      ]);
  }
  for (const g of d.meaning_groups ?? [])
    add("diffGroup", g.id, [
      g.name_zh,
      g.name_en,
      g.subtitle_zh,
      g.subtitle_en
    ]);
  for (const g of d.grammar_structures ?? [])
    for (const v of g.variants)
      add("diffGrammar", g.id + v.id, [
        g.part_of_speech,
        v.locale,
        v.content.text
      ]);
  d.meanings.forEach((meaning, i) => {
    const group = d.meaning_groups?.find(
      (g) => g.id === meaning.meaning_group_id
    );
    const num = i + 1;
    add(
      "diffMeaning",
      meaning.id,
      [
        meaning.part_of_speech,
        meaning.sub_pos,
        meaning.level,
        group?.name_zh,
        group?.name_en,
        meaning.frequency,
        ...(meaning.no_equivalents ?? [])
      ],
      num
    );
    for (const def of meaning.definitions)
      add(
        "diffDefinition",
        meaning.id + def.id,
        [def.locale, def.level, def.text],
        num
      );
    for (const eq of meaning.equivalents)
      add("diffEquivalent", meaning.id + eq.id, [eq.locale, eq.text], num);
    if (examples)
      for (const id of meaning.sentence_ids ?? []) {
        const row = resources.get(id);
        if (row)
          add(
            "diffExampleLink",
            meaning.id + id,
            [row.draft.variants[0]?.content.text],
            num
          );
      }
  });
  for (const sentence of examples ?? [])
    for (const v of sentence.draft.variants) {
      add("diffExample", sentence.id + v.id, [
        v.locale,
        v.level,
        v.content.text
      ]);
      for (const tr of v.translations)
        add("diffTranslation", v.id + tr.id, [tr.locale, tr.content.text]);
    }
  return rows;
}
function comparison(
  entry: NextEntry,
  publication: NextPublicationState
): Inspection {
  const old = publication.current!;
  const items: Finding[] = [];
  const visible = !!entry.sentence_resources && !old.sentence_texts;
  const before = fields(
    old.snapshot.draft,
    visible ? old.snapshot.sentence_resources : undefined
  );
  const after = fields(
    entry.draft,
    visible ? entry.sentence_resources : undefined
  );
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const a = before.get(id),
      b = after.get(id);
    if (a && b && a.key === "diffMeaning" && a.index !== b.index) {
      items.push({
        key: "diffOrder",
        index: b.index,
        before: String(a.index),
        after: String(b.index)
      });
    }
    if (!a || !b || (a.value !== b.value && a.key !== "diffExampleLink"))
      items.push({
        key: (b ?? a)!.key,
        index: b?.index ?? a?.index,
        before: a?.value,
        after: b?.value
      });
  }
  const changes = items.length;
  if (!visible) items.push({ key: "hiddenExamples" });
  if (!changes && publication.has_unpublished_changes)
    items.push({ key: "otherChanges" });
  return {
    kind: "diff",
    summary: changes ? "diffFound" : "noTextChanges",
    published: old.revision,
    items,
    ...counts(entry)
  };
}

export async function inspectEntry(
  api: Reads,
  kind: InspectionKind,
  state: EntryState,
  active: () => boolean = () => true,
  {
    versions,
    versionRoles
  }: Pick<StatusIntent, "versions" | "versionRoles"> = {}
): Promise<Inspection> {
  const { entry_id: id, revision, lifecycle_revision } = state;
  const base = { kind, draft: revision, items: [] };
  if (state.status === "published" && !state.current)
    throw new InspectionChanged();
  if (kind !== "diff" && versions?.some((v) => v !== revision))
    return { ...base, summary: "onlyDraft" };
  if (kind === "diff" && !state.current)
    return { ...base, summary: "neverPublished" };
  if (
    kind === "diff" &&
    (versions?.some((v) => v !== revision && v !== state.current?.revision) ||
      versionRoles?.some(
        ({ role, version }) =>
          version !== (role === "draft" ? revision : state.current?.revision)
      ))
  )
    return { ...base, summary: "onlyCurrent" };
  if (kind === "check" && state.status === "archived")
    return { ...base, summary: "archivedCheck" };
  const entry = await api.get(id);
  if (!active() || entry.id !== id || entry.revision !== revision)
    throw new InspectionChanged();
  let result: Inspection;
  if (kind === "diff") {
    const publication = await api.publication(id);
    if (
      !publication.current ||
      publication.entry_id !== id ||
      publication.current.entry_id !== id ||
      publication.current.id !== state.current?.id ||
      publication.current.revision !== state.current.revision ||
      publication.lifecycle_revision !== lifecycle_revision ||
      publication.status !== state.status ||
      publication.has_unpublished_changes !== state.has_unpublished_changes
    )
      throw new InspectionChanged();
    result = comparison(entry, publication);
  } else if (kind === "check") {
    const check = await api.publicationPreview(id, {
      base_revision: revision,
      base_lifecycle_revision: lifecycle_revision,
      poll_only: true
    });
    if (
      check.entry_id !== id ||
      check.revision !== revision ||
      check.lifecycle_revision !== lifecycle_revision
    )
      throw new InspectionChanged();
    const indexes = new Map<string, number>();
    entry.draft.meanings.forEach((s, i) => {
      for (const item of [s, ...s.definitions, ...s.equivalents])
        indexes.set(item.id, i + 1);
    });
    const items: Finding[] = [];
    for (const [key, issues] of [
      ["blocker", check.issues],
      ["advisory", check.warnings]
    ] as const) {
      for (const issue of issues)
        items.push({
          key,
          index: indexes.get(issue.meaning_id ?? issue.node_id),
          detail: clipStudioText(issue.message, 600)
        });
    }
    for (const r of check.follow_along_readiness ?? [])
      if (r.state !== "ready")
        items.push({
          key: "readiness",
          detail: [r.locale, r.message].filter(Boolean).join(" · "),
          readiness: r.message
            ? undefined
            : (
                {
                  missing_source: "inspectMissingSource",
                  not_prepared: "inspectNotPrepared",
                  preparing: "inspectPreparing",
                  unavailable: "inspectUnavailable"
                } as const
              )[r.state]
        });
    result = {
      kind,
      draft: revision,
      summary: check.issues.length
        ? "inspectionBlocked"
        : check.can_publish
          ? "checkClear"
          : "checkUnknown",
      items
    };
  } else result = inspectDraft(entry, kind, state.medium_locale);
  if (!active()) throw new InspectionChanged();
  const checkSentences = !!entry.sentence_resources?.length;
  const last = (await api.entryStates([id], checkSentences))?.[0];
  if (
    !last ||
    last.entry_id !== id ||
    last.revision !== revision ||
    last.lifecycle_revision !== lifecycle_revision ||
    last.status !== state.status ||
    last.current?.id !== state.current?.id ||
    last.current?.revision !== state.current?.revision ||
    last.has_unpublished_changes !== state.has_unpublished_changes
  )
    throw new InspectionChanged();
  if (checkSentences) {
    const stamps = new Map(
      last.sentence_revisions?.map((s) => [s.id, s.revision])
    );
    if (
      stamps.size !== entry.sentence_resources!.length ||
      entry.sentence_resources!.some((s) => stamps.get(s.id) !== s.revision)
    )
      throw new InspectionChanged();
  }
  return result;
}
