import type { Dialect, NextEntry, WordFormTypeV3 } from "@tsz/types";
import { expandFormContents, regionalVariants } from "@tsz/shared";
import { normalizeSentenceSurface } from "@/features/sentences/associationModel";

export interface NextTargetChoice {
  target_word_id: string;
  target_pos_id: string;
  target_base_form_id: string;
  target_form_id: string;
  target_variant_id: string;
  target_meaning_id: string;
  target_dialect: Dialect;
  headword: string;
  gloss: string;
  form_type?: WordFormTypeV3;
  part_of_speech?: string;
}

export function nextTargetChoices(
  entry: NextEntry,
  literal: string,
  targetLocale: string,
  mediumLocale: string,
  componentWords = false
): NextTargetChoice[] {
  const editor = entry.draft.form_editor;
  if (!editor || (componentWords && entry.kind !== "word")) return [];
  const wanted = normalizeSentenceSurface(literal);
  const result: NextTargetChoice[] = [];
  for (const pos of expandFormContents(editor).pos) {
    const meanings = entry.draft.meanings.filter(
      (meaning) => meaning.part_of_speech === pos.pos
    );
    const groupsByForm = new Map(
      pos.form_groups.flatMap((group) =>
        group.members.map((member) => [member.form_id, group] as const)
      )
    );
    const regularBase = pos.forms.find(
      (f) =>
        f.form_type === "base" && groupsByForm.get(f.id)?.scope !== "dedicated"
    );
    for (const form of pos.forms) {
      const group = groupsByForm.get(form.id);
      const dedicated = group?.scope === "dedicated";
      const base =
        form.form_type === "base"
          ? form
          : ((group &&
              pos.forms.find(
                (candidate) =>
                  candidate.form_type === "base" &&
                  groupsByForm.get(candidate.id) === group
              )) ??
            (componentWords || dedicated ? undefined : regularBase));
      if (!base) continue;
      const matched = regionalVariants(form.regional_variants).filter(
        (variant) =>
          (targetLocale === "en-GB" || targetLocale === "en-US"
            ? variant.dialect === "common" ||
              variant.dialect === (targetLocale === "en-GB" ? "uk" : "us")
            : true) && normalizeSentenceSurface(variant.spelling) === wanted
      );
      const allowedMeanings = dedicated
        ? meanings.filter((meaning) =>
            meaning.form_group_ids?.includes(group.id)
          )
        : meanings;
      for (const variant of matched) {
        for (const meaning of allowedMeanings) {
          const definition = (locale: string) =>
            meaning.definitions.find(
              (row) => row.locale === locale && row.text.trim()
            )?.text;
          const mediumGloss =
            definition(mediumLocale) ??
            meaning.equivalents.find(
              (row) => row.locale === mediumLocale && row.text.trim()
            )?.text;
          if (componentWords && !mediumGloss) continue;
          const region =
            targetLocale === "en" && variant.dialect !== "common"
              ? variant.dialect === "uk"
                ? "en-GB"
                : "en-US"
              : targetLocale;
          const gloss =
            mediumGloss ?? definition(region) ?? definition("en") ?? "";
          result.push({
            target_word_id: entry.id,
            target_pos_id: pos.pos_id,
            target_base_form_id: base.id,
            target_form_id: form.id,
            target_variant_id: variant.id,
            target_meaning_id: meaning.id,
            target_dialect: variant.dialect,
            headword: variant.spelling,
            gloss,
            form_type: form.form_type,
            part_of_speech: pos.pos
          });
        }
      }
    }
  }
  return result;
}
