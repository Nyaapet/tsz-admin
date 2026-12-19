import {
  expandFormContents,
  isSharedForms,
  regionalVariants
} from "@tsz/shared";
import type { NextDraft, PartOfSpeechCatalogItem } from "@tsz/types";
import {
  candidatePronunciation,
  planFormCandidates
} from "@/features/dictionary/assistant/formCandidatesModel";
import { replaceSharedContent } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { createStableVariantIdFactory } from "@/features/dictionary/word-creation-v3/operations";
import { emptyFormEditor } from "../FormsStep";
import { withFormQuestionSettings } from "../model";
import type { ImportRow, ImportTarget } from "./merge";
import { readingKey } from "./review";
import type { Reading, YuqueDocument } from "./parseDocument";

export function matchesName(
  s: string,
  item: {
    code: string;
    name_zh: string;
    name_en: string;
    abbreviation: string;
    short_name_zh: string;
    full_name_en: string;
  }
) {
  const key = (value: string) => value.trim().toLowerCase().replace(/\.$/u, "");
  return (
    !!s &&
    [
      item.code,
      item.name_zh,
      item.name_en,
      item.abbreviation,
      item.short_name_zh,
      item.full_name_en
    ].some((v) => v && key(v) === key(s))
  );
}
export function resolvePos(
  items: PartOfSpeechCatalogItem[],
  name: string,
  sub = ""
) {
  const candidates = items.filter((p) =>
    name ? matchesName(name, p) : p.sub_parts.some((x) => matchesName(sub, x))
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function importForms(
  doc: YuqueDocument,
  target: ImportTarget,
  draft: NextDraft,
  rows: ImportRow[]
) {
  if (!target.sections.includes("forms")) return;
  const catalog = target.catalog;
  const groups = new Map<string, Reading[]>();
  for (const item of doc.forms) {
    const key = readingKey(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const reading = group[0]!;
    const part = resolvePos(
      catalog.items.filter((i) => i.kind === target.kind),
      reading.pos
    );
    const type =
      reading.type === "原形"
        ? "base"
        : catalog.form_types?.find((t) => matchesName(reading.type, t))?.code;
    const row: ImportRow = {
      key: "forms:" + readingKey(reading),
      field: "forms",
      content: { kind: "forms", value: group },
      source: reading.source,
      after: [
        reading.pos,
        reading.type,
        reading.spelling,
        ...group.map((r) => [r.style, r.ipa, r.actual].join(" "))
      ].join(" · "),
      status: "review"
    };
    rows.push(row);
    if (
      !part ||
      !type ||
      !reading.spelling ||
      (type !== "base" && !part.allowed_form_types?.includes(type))
    )
      continue;
    const original = draft.form_editor ?? emptyFormEditor();
    const existing =
      original.pos
        .find((p) => p.pos === part.code)
        ?.forms.filter((f) => f.form_type === type) ?? [];
    const old = original.contents.find((c) => c.id === existing[0]?.content_id);
    if (old) {
      const variants = regionalVariants(old.regional_variants);
      row.before = variants
        .map((v) =>
          [
            v.spelling,
            ...v.pronunciations.map((p) =>
              [p.style, p.dict_phonetic, p.actual_pron].join(" ")
            )
          ].join(" · ")
        )
        .join(" / ");
      const complete = variants.every(
        (v) =>
          v.spelling === reading.spelling &&
          group.every((r) =>
            v.pronunciations.some(
              (p) =>
                p.style === r.style &&
                p.dict_phonetic === r.ipa &&
                (!r.actual || p.actual_pron === r.actual)
            )
          )
      );
      if (complete) {
        row.status = "same";
        continue;
      }
      if (
        existing.length !== 1 ||
        old.pronunciation_slots?.length ||
        variants.some(
          (v) =>
            (v.spelling && v.spelling !== reading.spelling) ||
            v.spelling_rich ||
            v.spelling_speech ||
            v.pronunciations.some(
              (p) =>
                p.dict_phonetic ||
                p.actual_pron ||
                p.audio_assets?.length ||
                p.voice_profile ||
                p.actual_pron_rich ||
                p.dict_phonetic_rich
            )
        )
      )
        continue;
    }
    const v = { spelling: reading.spelling, dict_phonetic: reading.ipa };
    const plan = planFormCandidates(
      original,
      [
        {
          pos: part.code,
          forms: [{ form_type: type, is_regular: true, uk: v, us: v }]
        }
      ],
      catalog.items
    );
    if (!plan.changed || !isSharedForms(plan.forms)) continue;
    const next = plan.forms;
    const binding = next.pos
      .find((p) => p.pos === part.code)
      ?.forms.find((f) => f.form_type === type);
    const content = next.contents.find((c) => c.id === binding?.content_id);
    if (
      !content ||
      next.pos
        .flatMap((p) => p.forms)
        .filter((f) => f.content_id === content.id).length !== 1
    )
      continue;
    const edited = structuredClone(content);
    for (const variant of regionalVariants(edited.regional_variants)) {
      const originalId = variant.pronunciations[0]?.id;
      variant.pronunciations = group.map((r, index) => {
        const p = candidatePronunciation(
          { spelling: r.spelling, dict_phonetic: r.ipa },
          "common",
          r.style
        );
        if (!index && originalId) p.id = originalId;
        if (r.actual) p.actual_pron = r.actual;
        return p;
      });
    }
    draft.form_editor = replaceSharedContent(
      next,
      edited,
      createStableVariantIdFactory(expandFormContents(next), [])
    );
    row.status = "add";
  }
  if (
    target.formQuestions &&
    draft.form_editor &&
    rows.some((r) => r.field === "forms" && r.status === "add")
  ) {
    return withFormQuestionSettings(target.draft, draft, catalog.form_types);
  }
}
