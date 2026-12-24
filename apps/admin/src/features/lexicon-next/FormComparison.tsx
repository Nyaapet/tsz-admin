import {
  expandFormContents,
  regionalVariants,
  pronunciationPlaybackSource,
  pronunciationSynthesisOrDefault,
  synthesisForLocale,
  speechAccentGroup
} from "@tsz/shared";
import type {
  NextDraft,
  PartOfSpeechCatalogResponse,
  VoiceSettingV3,
  RichTextV2V3
} from "@tsz/types";
import {
  useLexiconEditorTranslation,
  type LexiconEditorTranslation
} from "../dictionary/i18n/editor";
import {
  FormTypeLabelsProvider,
  useFormTypeLabel
} from "../dictionary/part-of-speech/FormTypeLabels";
import {
  PartOfSpeechLabelsProvider,
  usePartOfSpeechLabel
} from "../dictionary/part-of-speech/PartOfSpeechLabels";

import { toRichTextV2 } from "@tsz/voice-editor/core";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { v3ContentFingerprint } from "../dictionary/word-creation-v3/saveFlow";
import { cachedVoiceNames } from "../dictionary/word-creation/PronunciationPreview";

function voiceText(
  v: VoiceSettingV3,
  t: LexiconEditorTranslation,
  voiceNames: ReadonlyMap<string, string>
) {
  const name =
    voiceNames.get(v.voice_id) ??
    v.voice_id.replace(
      /^en-[a-z]{2}-(.+?)neural$/i,
      (_, part: string) => part[0]!.toUpperCase() + part.slice(1)
    );
  return [
    name,
    v.version_name === name || v.version_name?.startsWith(name + " ")
      ? undefined
      : v.version_name,
    ((100 + v.rate_percent) / 100).toFixed(2) + "×",
    (v.volume_percent ?? 100) + "%",
    v.pitch_semitones ? t("forms_pitch") + " " + v.pitch_semitones : "",
    v.style,
    v.style_degree,
    v.role,
    v.output_format
  ]
    .filter(Boolean)
    .join(" · ");
}

type Field = { label: string; value: string; marks?: RichTextV2V3 };
function FieldValue({ field }: { field?: Field }) {
  return field?.marks ? (
    <span className="tsz-phonetics">
      <RichTextReadOnly value={field.marks} />
    </span>
  ) : (
    field?.value || "—"
  );
}
export function formComparisonFields(
  draft: NextDraft,
  t: LexiconEditorTranslation,
  posLabel: (code: string) => string,
  formLabel: (code: string) => string,
  voiceNames: ReadonlyMap<string, string>
) {
  const fields = new Map<string, Field>();
  if (!draft.form_editor) return fields;
  const excluded = new Set(
    draft.form_question_eligibility
      ?.filter((s) => !s.eligible)
      .map((s) => s.form_id)
  );
  for (const pos of expandFormContents(draft.form_editor).pos) {
    for (const form of pos.forms) {
      const heading = posLabel(pos.pos) + " · " + formLabel(form.form_type);
      fields.set(form.id, {
        label: heading,
        value: excluded.has(form.id)
          ? t("question_excluded")
          : t("question_eligible")
      });
      for (const side of ["uk", "us"] as const) {
        const locale = side === "uk" ? "en-GB" : "en-US";
        const variants = regionalVariants(form.regional_variants, side);
        variants.forEach((v, index) => {
          const key = [form.id, side, index].join("/");
          const title = [
            heading,
            t(side === "uk" ? "dialect_uk" : "dialect_us"),
            variants.length > 1 ? String(index + 1) : ""
          ]
            .filter(Boolean)
            .join(" · ");
          fields.set(key, {
            label: title + " · " + t("spelling"),
            value: v.spelling
          });
          fields.set(key + "/regular", {
            label: title + " · " + t("forms_irregular"),
            value: t(v.is_regular ? "no" : "yes")
          });
          v.pronunciations.forEach((p, i) => {
            const s = pronunciationSynthesisOrDefault(p);
            const selected = synthesisForLocale(s, locale, v.dialect);
            const { profile } = pronunciationPlaybackSource(
              v.spelling,
              p,
              v.spelling_speech,
              locale,
              v.dialect
            );
            const voices =
              profile?.voices.filter(
                (x) =>
                  x.enabled &&
                  (!x.locale || speechAccentGroup(x.locale, x.accent) === side)
              ) ?? [];
            const source =
              selected.source ??
              (selected.use_spelling ? "spelling" : selected.alphabet);
            const labels = [
              title,
              t("forms_reading_number", { index: i + 1 })
            ].join(" · ");
            const add = (name: string, label: string, value: string) =>
              fields.set(key + "/" + i + "/" + name, {
                label: labels + " · " + label,
                value
              });
            add("style", t("reading"), p.style ? t(`reading_${p.style}`) : "—");
            add("dict", t("dictionary_phonetic"), p.dict_phonetic);
            add(
              "actual",
              t("actual_pronunciation"),
              p.actual_pron_rich?.text ?? p.actual_pron
            );
            add(
              "source",
              t("forms_source"),
              source === "spelling"
                ? t("spelling")
                : source === "upload"
                  ? t("forms_recording")
                  : source === "none"
                    ? "—"
                    : source.toUpperCase()
            );
            const marks =
              p.actual_pron_rich && toRichTextV2(p.actual_pron_rich);
            if (marks?.annotations.length) {
              fields.set(key + "/" + i + "/marks", {
                label: labels + " · " + t("forms_marks"),
                value: v3ContentFingerprint(marks.annotations),
                marks
              });
            }
            const recordings = p.audio_assets?.filter(
              (asset) => speechAccentGroup(asset.locale) === side
            );
            if (recordings?.length)
              add(
                "recordings",
                t("forms_recording"),
                recordings
                  .map((asset) =>
                    [
                      asset.original_name,
                      asset.is_default ? t("forms_default_recording") : "",
                      asset.id
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  )
                  .join("\n")
              );
            add("ipa", "IPA", selected.ipa);
            add("ups", "UPS", selected.ups);
            if (source !== "upload" && source !== "none")
              add(
                "voices",
                t("forms_voice"),
                profile?.dubbing?.[side].mode === "inherit"
                  ? t("forms_default")
                  : voices.map((x) => voiceText(x, t, voiceNames)).join("\n") ||
                      t("forms_default")
              );
          });
        });
      }
    }
  }
  return fields;
}
type Props = { local: NextDraft; server: NextDraft };
function ChangedForms({ local, server }: Props) {
  const { t } = useLexiconEditorTranslation();
  const pos = usePartOfSpeechLabel(),
    form = useFormTypeLabel();
  const names = cachedVoiceNames();
  const left = formComparisonFields(local, t, pos, form, names);
  const right = formComparisonFields(server, t, pos, form, names);
  const changed = [...new Set([...left.keys(), ...right.keys()])].filter(
    (key) =>
      left.get(key)?.value !== right.get(key)?.value ||
      left.get(key)?.label !== right.get(key)?.label
  );
  if (!changed.length) return null;
  return (
    <section className="forms-differences">
      <h3>{t("forms_differences")}</h3>
      <table aria-label={t("forms_differences")}>
        <thead>
          <tr>
            <th>{t("next_editor_forms")}</th>
            <th>{t("forms_local")}</th>
            <th>{t("forms_server")}</th>
          </tr>
        </thead>
        <tbody>
          {changed.map((k) => {
            const l = left.get(k),
              r = right.get(k);
            return (
              <tr key={k}>
                <th scope="row">{l?.label ?? r?.label}</th>
                <td>
                  <FieldValue field={l} />
                </td>
                <td>
                  {r && l && r.label !== l.label ? (
                    <small>{r.label}</small>
                  ) : null}
                  <FieldValue field={r} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
export function FormComparison({
  catalog,
  ...props
}: Props & { catalog?: PartOfSpeechCatalogResponse }) {
  return (
    <PartOfSpeechLabelsProvider items={catalog?.items}>
      <FormTypeLabelsProvider items={catalog?.form_types}>
        <ChangedForms {...props} />
      </FormTypeLabelsProvider>
    </PartOfSpeechLabelsProvider>
  );
}
