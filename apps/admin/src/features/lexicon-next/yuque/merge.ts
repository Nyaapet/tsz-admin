import type {
  NextAgentSection,
  NextDraft,
  NextEquivalentCatalog,
  NextSense,
  NextSentence,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { draftProblem, newSense, senseSummary } from "../model";
import {
  commonnessUnits,
  equivalentKey,
  setEquivalentScore,
  emptyEquivalentMetadata
} from "../equivalents";
import { newSentenceVariant } from "../sentenceDrafts";
import { exampleLevels } from "../sentenceModel";
import { generatedRelationCandidates } from "../generatedRelations";
import { importForms, matchesName, resolvePos } from "./importForms";
import type { ImportedSense, Source, YuqueDocument } from "./parseDocument";

export type ImportTarget = {
  draft: NextDraft;
  target: string;
  medium: string;
  actor: string;
  kind: "word" | "phrase";
  catalog: PartOfSpeechCatalogResponse;
  sections: NextAgentSection[];
  scores: boolean;
  metadata: boolean;
  subtitles: boolean;
  details: boolean;
  formQuestions: boolean;
  resources: Record<string, NextSentence>;
  tags?: NextEquivalentCatalog;
};
export type ImportRow = {
  field:
    | "forms"
    | "groups"
    | "senses"
    | "definitions"
    | "examples"
    | "equivalents"
    | "relations"
    | "sub"
    | "level"
    | "context"
    | "warning";
  key: string;
  source: Source;
  after: string;
  before?: string;
  append?: boolean;
  status: "add" | "same" | "conflict" | "review" | "skip";
  number?: string;
  choice?: "use" | "level" | "sense" | "sub";
  options?: { value: string; label: string }[];
};
export type ImportPlan = {
  draft: NextDraft;
  sentences: NextSentence[];
  rows: ImportRow[];
  changed: boolean;
  blocked?: "headword" | "language" | "structure" | "limit";
  reason?: string;
};
export type Decisions = Record<string, string>;
const uid = () => crypto.randomUUID();
const same = (a: string, b: string) => equivalentKey(a) === equivalentKey(b);
const isPlaceholder = (s: NextSense) =>
  !s.definitions.length &&
  !s.equivalents.length &&
  !s.sentence_ids?.length &&
  !s.relations?.length &&
  !s.no_equivalents?.length &&
  !s.component_usages?.length &&
  !s.form_group_ids?.length &&
  !s.sub_pos &&
  !s.depends_on_context &&
  (!s.level || s.level === "A1") &&
  (!s.frequency || /^0(?:\.0{1,2})?$/.test(s.frequency));
function matches(s: NextSense, record: ImportedSense) {
  return (
    s.definitions.some(
      (d) =>
        d.text &&
        record.definitions.some(
          (v) => v.lang === d.locale && same(v.text, d.text)
        )
    ) ||
    (s.definitions.length === 0 &&
      s.equivalents.length > 0 &&
      record.equivalents.length > 0 &&
      s.equivalents.length === record.equivalents.length &&
      record.equivalents.every((r) =>
        s.equivalents.some((v) => same(v.text, r.word))
      ))
  );
}
const level = (s: string) => exampleLevels.find((l) => l === s);
function clean(s: string, max: number) {
  return s.length <= max && !!s.trim() && !/\p{Cc}/u.test(s);
}
function planChildren(
  record: ImportedSense,
  s: NextSense,
  target: ImportTarget,
  plan: ImportPlan,
  choices: Decisions,
  url: string,
  title: string
) {
  const { draft, rows, sentences } = plan;
  const { medium, sections } = target;
  const number = record.number;
  const originals =
    target.draft.senses.find((v) => v.id === s.id)?.definitions ?? [];
  function add(
    field: ImportRow["field"],
    index: number,
    source: Source,
    after: string
  ) {
    const row: ImportRow = {
      field,
      source,
      key: field + ":" + number + ":" + index,
      after,
      number,
      status: "review"
    };
    rows.push(row);
    return row;
  }
  function choose(row: ImportRow) {
    row.choice = "use";
    row.key +=
      ":" + (target.draft.senses.some((v) => v.id === s.id) ? s.id : "new");
    const apply = choices[row.key] === "use";
    row.status = apply ? "add" : "conflict";
    return apply;
  }
  if (sections.includes("definitions"))
    for (const [i, d] of record.definitions.entries()) {
      const row = add(
        "definitions",
        i,
        d.source,
        [d.lang, d.level, d.style, d.text].join(" · ")
      );
      if (
        !["en", "en-US", "en-GB", medium].includes(d.lang) ||
        !clean(d.text, 5000) ||
        (d.level && !level(d.level))
      )
        continue;
      const match = (v: NextSense["definitions"][number]) =>
        v.locale === d.lang && same(v.text, d.text);
      const exact = s.definitions.find(
        (v) =>
          match(v) &&
          v.level === (target.details ? d.level || undefined : undefined) &&
          v.style === d.style
      );
      if (exact) {
        row.status = "same";
        continue;
      }
      // Each CEFR row is a separate definition, even when the wording is identical.
      const repeated = record.definitions.some(
        (other) =>
          other !== d && other.lang === d.lang && same(other.text, d.text)
      );
      const prev = repeated
        ? undefined
        : s.definitions.find(
            (v) => match(v) && originals.some((o) => o.id === v.id)
          );
      if (prev) {
        if ((prev.level === d.level || !d.level) && prev.style === d.style) {
          row.status = "same";
          continue;
        }
        row.before = [prev.locale, prev.level, prev.style, prev.text].join(
          " · "
        );
        if (!target.details || !choose(row)) continue;
        if (level(d.level)) prev.level = level(d.level);
        prev.style = d.style;
      } else {
        const similar =
          originals.filter(
            (v) =>
              v.locale === d.lang &&
              v.level === d.level &&
              v.style === d.style &&
              v.text.trim()
          ) ?? [];
        if (similar.length) {
          row.append = true;
          row.before = similar.map((v) => v.text).join(" / ");
          if (!choose(row)) continue;
        }
        s.definitions.push({
          id: uid(),
          locale: d.lang,
          text: d.text,
          style: d.style,
          ...(target.details && level(d.level) ? { level: level(d.level) } : {})
        });
      }
      row.status = "add";
    }
  if (sections.includes("equivalents"))
    for (const [i, r] of record.equivalents.entries()) {
      const row = add(
        "equivalents",
        i,
        r.source,
        [r.word, r.score, r.usage].filter(Boolean).join(" · ")
      );
      const units = commonnessUnits(r.score);
      if (
        !clean(r.word, 200) ||
        (r.score && units === undefined) ||
        s.no_equivalents?.includes(medium)
      )
        continue;
      const score = units !== undefined ? (units / 10).toFixed(1) : undefined;
      const found = s.equivalents.find(
        (v) => v.locale === medium && same(v.text, r.word)
      );
      const original = found ?? { id: uid(), text: r.word, locale: medium };
      let next = original;
      if (target.scores) {
        const prior = found?.metadata?.commonness.find(
          (v) => !v.domain_id
        )?.score;
        if (score && (!prior || commonnessUnits(prior) !== units)) {
          if (prior) {
            row.before = original.text + " · " + prior;
            if (!choose(row)) continue;
          }
          next = setEquivalentScore(next, undefined, score);
        }
        const tags = target.tags;
        if (tags && r.usage) {
          const meta = next.metadata ?? emptyEquivalentMetadata();
          const match = [...tags.registers, ...tags.domains].filter(
            (v) => v.name_zh === r.usage || v.name_en === r.usage
          );
          if (match.length === 1) {
            const key = tags.registers.includes(match[0]!)
              ? "register_ids"
              : "domain_ids";
            if (!meta[key].length)
              next = { ...next, metadata: { ...meta, [key]: [match[0]!.id] } };
          }
        }
      }
      if (!found) s.equivalents.push(next);
      else if (next !== found)
        s.equivalents[s.equivalents.indexOf(found)] = next;
      row.status = next === found ? "same" : "add";
    }
  for (const [i, r] of record.relations.entries()) {
    const row = add(
      "relations",
      i,
      r.source,
      [r.word, r.gloss, r.score].join(" · ")
    );
    if (
      !sections.includes("relations") ||
      !r.score ||
      !/^\d+(?:\.\d{1,2})?$/u.test(r.score)
    )
      continue;
    const [v] = generatedRelationCandidates(
      draft,
      [{ ...r, sense: 0, score: Number(r.score) }],
      1
    );
    if (!v) continue;
    const existing = s.relations?.find(
      (a) =>
        a.relation === v.kind &&
        a.pending_target_headword &&
        same(a.pending_target_headword, v.word)
    );
    if (existing) {
      row.before = [
        existing.pending_target_headword,
        existing.pending_target_gloss,
        existing.score
      ].join(" · ");
      if (
        existing.pending_target_gloss === v.gloss &&
        Number(existing.score) === v.score
      )
        row.status = "same";
      continue;
    }
    // A bound relation no longer has a pending word. Without its display
    // snapshot a new text row could duplicate it, so ask the editor to check.
    if (s.relations?.some((a) => a.relation === v.kind && a.target_word_id))
      continue;
    (s.relations ??= []).push({
      id: uid(),
      relation: v.kind,
      pending_target_headword: v.word,
      pending_target_gloss: v.gloss,
      score: String(v.score)
    });
    row.status = "add";
  }
  for (const [i, r] of record.examples.entries()) {
    const row = add(
      "examples",
      i,
      r.source,
      [r.text, r.translation, r.level].filter(Boolean).join(" · ")
    );
    row.key = "example:" + number + ":" + i;
    if (
      !sections.includes("examples") ||
      !clean(r.text, 500) ||
      !clean(r.translation, 5000)
    )
      continue;
    const selected = level(r.level) || level(choices[row.key] ?? "");
    if (!level(r.level)) {
      row.choice = "level";
      if (choices[row.key] === "skip") {
        row.status = "skip";
        continue;
      }
    }
    const candidates = [
      ...Object.values(target.resources),
      ...sentences
    ].filter((item) =>
      item.draft.variants.some(
        (v) => v.locale === target.target && v.content.text.trim() === r.text
      )
    );
    if (candidates.length) {
      const hit =
        candidates.find((a) => s.sentence_ids?.includes(a.id)) ??
        candidates[0]!;
      const variant = hit.draft.variants.find(
        (v) => v.locale === target.target
      )!;
      if (
        !variant.translations.some(
          (t) => t.locale === medium && same(t.content.text, r.translation)
        ) ||
        (selected && variant.level !== selected)
      )
        continue;
      if (s.sentence_ids?.includes(hit.id)) {
        delete row.choice;
        row.status = "same";
        continue;
      }
      if (!selected || candidates.length !== 1) continue;
      (s.sentence_ids ??= []).push(hit.id);
      row.status = "add";
      continue;
    }
    if (!selected) continue;
    const variant = newSentenceVariant(target.target);
    variant.level = selected;
    variant.content.text = r.text;
    variant.translations = [
      {
        id: uid(),
        locale: medium,
        style: "balanced_fluency",
        content: { version: 2, text: r.translation, annotations: [] },
        metadata: { freedom: 50, sources: [] }
      }
    ];
    if (variant.metadata)
      variant.metadata.sources = [
        {
          id: uid(),
          source_type: "web",
          title: title.slice(0, 180),
          url: url.split("#")[0]!,
          locator: r.source.path.slice(0, 180)
        }
      ];
    const id = uid();
    sentences.push({
      id,
      target_language: "en",
      owner_id: target.actor,
      revision: 0,
      updated_at: "",
      reference_count: 0,
      draft: { schema_version: 1, variants: [variant] }
    });
    (s.sentence_ids ??= []).push(id);
    row.status = "add";
  }
}

export function buildImport(
  doc: YuqueDocument,
  url: string,
  target: ImportTarget,
  choices: Decisions
): ImportPlan {
  let draft = structuredClone(target.draft);
  const rows: ImportRow[] = [];
  const plan: ImportPlan = { draft, rows, sentences: [], changed: false };
  if (
    !doc.headword ||
    !same(doc.headword, draft.headword) ||
    doc.forms.some(
      (f) =>
        (f.type === "原形" || f.type === "base") &&
        !same(f.spelling, draft.headword)
    )
  )
    return { ...plan, blocked: "headword" };
  if (
    target.medium !== "zh-Hans" ||
    !["en-US", "en-GB"].includes(target.target)
  )
    return { ...plan, blocked: "language" };
  if (!doc.senses.length && !doc.forms.length)
    return { ...plan, blocked: "structure" };
  const { sections, catalog } = target;
  const parts = catalog.items.filter((p) => p.kind === target.kind);
  const used = new Set<string>();
  const placeholders = (target.draft.sense_groups ?? []).filter(
    (g) =>
      ![g.name_en, g.name_zh, g.subtitle_zh, g.subtitle_en].some((v) =>
        v?.trim()
      )
  );
  const empty = (s: NextSense) =>
    isPlaceholder(s) &&
    (!s.sense_group_id || placeholders.some((g) => g.id === s.sense_group_id));
  const groups = new Map<string, string>();
  if (sections.includes("groups"))
    for (const [i, g] of doc.groups.entries()) {
      const matches =
        draft.sense_groups?.filter(
          (v) => same(v.name_zh, g.zh) || same(v.name_en, g.en)
        ) ?? [];
      const found = matches[0];
      const row: ImportRow = {
        field: "groups",
        source: g.source,
        after: [g.zh, g.en, g.subZh, g.subEn].filter(Boolean).join(" · "),
        key: "group:" + i,
        status: "review"
      };
      rows.push(row);
      if (
        matches.length > 1 ||
        doc.groups.some(
          (other) =>
            other !== g && (same(other.zh, g.zh) || same(other.en, g.en))
        )
      )
        continue;
      if (found) {
        row.before = [
          found.name_zh,
          found.name_en,
          found.subtitle_zh,
          found.subtitle_en
        ]
          .filter(Boolean)
          .join(" · ");
        if (!same(found.name_zh, g.zh) || !same(found.name_en, g.en)) continue;
        groups.set(g.zh, found.id);
        row.status = "same";
        if (target.subtitles) {
          if (
            (g.subEn && found.subtitle_en && found.subtitle_en !== g.subEn) ||
            (g.subZh && found.subtitle_zh && found.subtitle_zh !== g.subZh)
          ) {
            row.choice = "use";
            row.key += ":" + found.id;
            if (choices[row.key] !== "use") {
              row.status = "conflict";
              continue;
            }
            if (g.subEn) found.subtitle_en = g.subEn;
            if (g.subZh) found.subtitle_zh = g.subZh;
            row.status = "add";
          }
          if (!found.subtitle_en && g.subEn) {
            found.subtitle_en = g.subEn;
            row.status = "add";
          }
          if (!found.subtitle_zh && g.subZh) {
            found.subtitle_zh = g.subZh;
            row.status = "add";
          }
        }
        continue;
      }
      const id = uid();
      (draft.sense_groups ??= []).push({
        id,
        name_zh: g.zh,
        name_en: g.en,
        ...(target.subtitles
          ? {
              subtitle_zh: g.subZh || undefined,
              subtitle_en: g.subEn || undefined
            }
          : {})
      });
      groups.set(g.zh, id);
      row.status = "add";
    }
  // Resolve all matches against the original draft. Consuming a target in one
  // row must never cause another row to become an implicit new sense.
  const identity = doc.senses.map((record) => {
    const pos = resolvePos(parts, record.pos, record.sub);
    const pool = target.draft.senses.filter(
      (s) => s.part_of_speech === pos?.code
    );
    const hits = pool.filter((s) => matches(s, record));
    return { record, pos, pool, hits };
  });
  const claims = new Map<string, number>();
  for (const { hits } of identity)
    for (const s of hits) claims.set(s.id, (claims.get(s.id) ?? 0) + 1);
  const reserved = new Set(
    identity.flatMap(({ hits }) =>
      hits.length === 1 && claims.get(hits[0]!.id) === 1 ? [hits[0]!.id] : []
    )
  );
  if (sections.includes("senses"))
    for (const { record: r, pos, pool, hits } of identity) {
      const { number, source } = r;
      const row: ImportRow = {
        field: "senses",
        source,
        after: [r.label, r.pos, r.sub, r.level, r.group]
          .filter(Boolean)
          .join(" · "),
        key: "sense:" + number,
        number,
        status: "review"
      };
      rows.push(row);
      if (!pos) continue;
      const choice = choices[row.key];
      const automatic =
        hits.length === 1 && claims.get(hits[0]!.id) === 1
          ? hits[0]
          : undefined;
      let picked = automatic;
      if (!automatic && pool.some((s) => !empty(s))) {
        row.choice = "sense";
        row.options = pool.flatMap((s, i) =>
          used.has(s.id) || reserved.has(s.id)
            ? []
            : [
                {
                  value: s.id,
                  label: [
                    i + 1,
                    senseSummary(s, target.target, target.medium) ??
                      pos.name_zh,
                    s.level
                  ]
                    .filter(Boolean)
                    .join(" · ")
                }
              ]
        );
        if (choice === "skip") {
          row.status = "skip";
          continue;
        }
        picked = pool.find(
          (s) => s.id === choice && row.options?.some((o) => o.value === s.id)
        );
        if (!picked && choice !== "new") continue;
      }
      if (!picked && choice !== "new")
        picked = pool.find((s) => empty(s) && !used.has(s.id));
      const sense =
        draft.senses.find((s) => s.id === picked?.id) ??
        newSense(pos.code, undefined, false);
      if (!picked) draft.senses.push(sense);
      used.add(sense.id);
      const blank = !picked || empty(picked);
      row.status = blank ? "add" : "same";
      if (picked)
        row.before = senseSummary(picked, target.target, target.medium);
      function assign(
        key: "level" | "depends_on_context" | "sense_group_id" | "sub_pos",
        value: string | boolean | undefined
      ) {
        if (value === undefined || sense[key] === value) return;
        if (!blank && sense[key] !== undefined) {
          const id = key + ":" + number + ":" + sense.id;
          const accept = choices[id] === "use";
          const describe = (v: string | boolean) =>
            key === "sense_group_id"
              ? (draft.sense_groups?.find((g) => g.id === v)?.name_zh ?? "—")
              : String(v);
          rows.push({
            key: id,
            source,
            field:
              key === "depends_on_context"
                ? "context"
                : key === "sense_group_id"
                  ? "groups"
                  : key === "sub_pos"
                    ? "sub"
                    : "level",
            number,
            after: describe(value),
            before: describe(sense[key]!),
            status: accept ? "add" : "conflict",
            choice: "use"
          });
          if (!accept) return;
        }
        Object.assign(sense, { [key]: value });
        row.status = "add";
      }
      if (target.metadata) {
        assign("level", level(r.level));
        assign("depends_on_context", r.depends);
        if (!level(r.level))
          rows.push({
            key: "level-missing:" + number,
            field: "level",
            source,
            number,
            after: r.level || "—",
            status: "review"
          });
      }
      const groupId = groups.get(r.group);
      if (r.group && !groupId && sections.includes("groups"))
        rows.push({
          source,
          number,
          key: "missingGroup:" + number,
          field: "groups",
          after: r.group,
          status: "review"
        });
      assign("sense_group_id", groupId);
      if (sections.includes("grammar") && r.sub) {
        const sub = pos.sub_parts.find((v) => matchesName(r.sub, v));
        if (sub) {
          draft.grammar_structures ??= [];
          assign("sub_pos", sub.code);
        } else {
          const key = "sub:" + number + ":" + (picked?.id ?? "new");
          const selected = pos.sub_parts.find((v) => v.code === choices[key]);
          rows.push({
            key,
            source,
            field: "sub",
            number,
            after: r.sub,
            status: selected
              ? "add"
              : choices[key] === "skip"
                ? "skip"
                : "review",
            choice: "sub",
            options: pos.sub_parts.map((v) => ({
              value: v.code,
              label: v.name_zh
            }))
          });
          if (selected) {
            draft.grammar_structures ??= [];
            assign("sub_pos", selected.code);
          }
        }
      }
      planChildren(r, sense, target, plan, choices, url, doc.title);
    }
  // The editor seeds a blank group shared by all unfilled parts of speech.
  // Only reuse its identity when every old reference has moved to an import.
  for (const g of placeholders) {
    if (
      !draft.sense_groups ||
      draft.senses.some((s) => s.sense_group_id === g.id)
    )
      continue;
    const moved = target.draft.senses.find(
      (s) => s.sense_group_id === g.id && empty(s)
    );
    const assigned =
      moved && draft.senses.find((s) => s.id === moved.id)?.sense_group_id;
    if (!assigned || target.draft.sense_groups?.some((x) => x.id === assigned))
      continue;
    const next = draft.sense_groups.find((x) => x.id === assigned);
    if (!next) continue;
    draft.sense_groups = draft.sense_groups
      .filter((x) => x.id !== assigned)
      .map((x) => (x.id === g.id ? { ...next, id: g.id } : x));
    for (const s of draft.senses)
      if (s.sense_group_id === assigned) s.sense_group_id = g.id;
  }
  try {
    draft = importForms(doc, target, draft, rows) ?? draft;
  } catch {
    return { ...plan, blocked: "structure" };
  }
  for (const [i, source] of doc.warnings.entries())
    rows.push({
      key: "warning:" + i,
      field: "warning",
      status: "review",
      source,
      after: source.path
    });
  const reason = draftProblem(draft, target.scores);
  return {
    ...plan,
    draft,
    changed:
      JSON.stringify(draft) !== JSON.stringify(target.draft) ||
      !!plan.sentences.length,
    ...(reason ? { blocked: "limit" as const, reason } : {})
  };
}
