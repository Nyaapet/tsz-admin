import { Fragment } from "react";
import { speechAccentGroup } from "@tsz/shared";
import type { AdminSpeechVoice, AdminVoiceLibraryItem } from "@tsz/types";
import {
  useVoiceTranslation,
  defaultVoiceTranslation,
  voiceLabel,
  type VoiceTranslation
} from "./i18n";
import { personalityNames, scenarioNames, styleNames } from "./voice-labels";

export const modelNames: Record<string, string> = {
  hd_flash: "HD Flash · 普通高清",
  neural_hd: "Neural HD",
  multilingual: "Multilingual",
  neural: "Neural",
  hd_omni: "HD Omni"
};
export const genderNames: Record<string, string> = {
  female: "女声",
  male: "男声",
  neutral: "中性"
};
export const ageNames: Record<string, string> = {
  Child: "儿童",
  Teen: "青少年",
  YoungAdult: "青年",
  Adult: "成年",
  Senior: "老年"
};
export const ageOrder = Object.keys(ageNames);
const languages = new Intl.DisplayNames(["zh-CN"], { type: "language" });
const regions = new Intl.DisplayNames(["zh-CN"], { type: "region" });
export const interfaceNames = {
  "zh-Hans": { language: languages, region: regions },
  "zh-Hant": {
    language: new Intl.DisplayNames(["zh-Hant"], { type: "language" }),
    region: new Intl.DisplayNames(["zh-Hant"], { type: "region" })
  },
  "en-GB": {
    language: new Intl.DisplayNames(["en-GB"], { type: "language" }),
    region: new Intl.DisplayNames(["en-GB"], { type: "region" })
  },
  "en-US": {
    language: new Intl.DisplayNames(["en-US"], { type: "language" }),
    region: new Intl.DisplayNames(["en-US"], { type: "region" })
  }
};
const interfaceNamesFor = (locale: string) =>
  interfaceNames[locale as keyof typeof interfaceNames] ??
  interfaceNames["zh-Hans"];
export const accentNames = { gb: "英式", us: "美式", none: "不归类" };
export function voiceAccent(voice: AdminSpeechVoice) {
  const group = speechAccentGroup(voice.locale, voice.accent);
  return group === "uk" ? "gb" : group === "us" ? "us" : "none";
}
export function language(voice: AdminSpeechVoice, interfaceLocale = "zh-Hans") {
  return (
    interfaceNamesFor(interfaceLocale).language.of(
      voice.locale.split("-")[0]!
    ) ?? voice.locale
  );
}
export function region(voice: AdminSpeechVoice, interfaceLocale = "zh-Hans") {
  const code = new Intl.Locale(voice.locale).region;
  return code
    ? (interfaceNamesFor(interfaceLocale).region.of(code) ?? code)
    : "未提供";
}
export function list(
  values: string[] | null | undefined,
  labels: Record<string, string> = {},
  t: VoiceTranslation = defaultVoiceTranslation
) {
  return values?.length
    ? [
        ...new Set(
          values.map((value) =>
            voiceLabel(labels[value.toLowerCase()] ?? value, t)
          )
        )
      ].join(t("list_separator"))
    : values
      ? t("none")
      : t("not_provided");
}

export const accentKeys = ["gb", "us", "none"] as const;
export function VoiceAccentLabel({ voice }: { voice: AdminSpeechVoice }) {
  const { t } = useVoiceTranslation();
  const key = voiceAccent(voice);
  return (
    <span className="voice-catalog-accent">
      <span aria-hidden className={"voice-accent-dot voice-accent-" + key} />
      {voiceLabel(accentNames[key], t)}
    </span>
  );
}
export function voiceLocale(
  voice: AdminSpeechVoice,
  locale: string,
  t: VoiceTranslation
) {
  return language(voice, locale) + " · " + voiceLabel(region(voice, locale), t);
}
export function voiceAge(voice: AdminSpeechVoice, t: VoiceTranslation) {
  const age = voice.metadata?.age_group;
  return age ? voiceLabel(ageNames[age] ?? age, t) : t("age_not_provided");
}
export function voiceGender(voice: AdminSpeechVoice, t: VoiceTranslation) {
  return voiceLabel(
    genderNames[voice.gender.toLowerCase()] ?? t("gender_not_provided"),
    t
  );
}
export function voiceModel(voice: AdminSpeechVoice, t: VoiceTranslation) {
  const model = voice.metadata?.model ?? voice.capability_evidence?.model;
  return model ? voiceLabel(modelNames[model] ?? model, t) : t("not_provided");
}
export function voiceRoles(voice: AdminSpeechVoice, t: VoiceTranslation) {
  return list(
    voice.capability_evidence
      ? voice.capability_evidence.roles
      : voice.metadata?.roles,
    {},
    t
  );
}
export function voiceDescription(
  voice: AdminSpeechVoice,
  info: AdminVoiceLibraryItem | undefined,
  t: VoiceTranslation
) {
  return (
    (info?.description_zh ??
      voice.metadata?.description ??
      t("no_description_yet_preview_the_voice_to_hear_it")) ||
    t("description_cleared")
  );
}
export function VoiceCatalogInfo({
  voice,
  info
}: {
  voice: AdminSpeechVoice;
  info?: AdminVoiceLibraryItem;
}) {
  const { t, i18n } = useVoiceTranslation();
  const details = [
    [t("catalog_id"), voice.metadata?.provider_voice_id ?? voice.alias],
    [
      t("accent_classification"),
      voiceLabel(accentNames[voiceAccent(voice)], t)
    ],
    [t("catalog_locale"), voiceLocale(voice, i18n.language, t)],
    [t("gender"), voiceGender(voice, t)],
    [t("age_group"), voiceAge(voice, t)],
    [t("catalog_description"), voiceDescription(voice, info, t)],
    [
      t("catalog_traits"),
      list(voice.metadata?.personalities, personalityNames, t)
    ],
    [
      t("suggested_scenarios"),
      list(voice.metadata?.scenarios, scenarioNames, t)
    ],
    [t("model"), voiceModel(voice, t)],
    [
      t("available_styles"),
      list(["neutral", ...voice.capabilities.styles], styleNames, t)
    ],
    [t("available_roles"), voiceRoles(voice, t)]
  ] as const;
  return (
    <dl className="voice-catalog-info">
      {details.map(([title, value]) => (
        <Fragment key={title}>
          <dt>{title}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
