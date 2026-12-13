import { expandFormContents, primaryRegionalVariant } from "@tsz/shared";
import type { AssistantCandidatePos, NextDraft } from "@tsz/types";

// Keep the candidate identity for questions, but start from the configured spelling
// and dictionary IPA. Never flatten multiple groups, alternative spellings or readings.
export function configuredForms(
  draft: NextDraft,
  groups: AssistantCandidatePos[]
) {
  if (!draft.form_editor?.pos.length) return groups;
  const editor = expandFormContents(draft.form_editor);
  return groups.map((group) => {
    const part = editor.pos.find((p) => p.pos === group.pos);
    if (!part || part.form_groups.length !== 1) return group;
    return {
      ...group,
      forms: group.forms.map((candidate) => {
        const matches = part.forms.filter(
          (f) => f.form_type === candidate.form_type
        );
        if (matches.length !== 1) return candidate;
        const regions = matches[0]!.regional_variants;
        if (regions.mode === "uk_us_many") return candidate;
        function read(side: "uk" | "us") {
          const variant = primaryRegionalVariant(regions, side);
          const reading = variant.pronunciations[0];
          if (variant.pronunciations.length > 1) return;
          // An explicitly blank IPA is a valid draft value. It must not
          // discard either spelling or the other dialect's reading.
          if (!variant.spelling.trim() && !reading?.dict_phonetic.trim())
            return;
          return {
            spelling: variant.spelling.trim()
              ? variant.spelling
              : candidate[side].spelling,
            dict_phonetic: reading?.dict_phonetic ?? ""
          };
        }
        const uk = read("uk"),
          us = read("us");
        return uk || us
          ? { ...candidate, uk: uk ?? candidate.uk, us: us ?? candidate.us }
          : candidate;
      })
    };
  });
}
