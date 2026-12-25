import {
  defaultLexiconEditorTranslation as creationDefaultT,
  type LexiconEditorTranslation as CreationTranslation
} from "../i18n/editor";
import { primaryRegionalVariant, regionalVariants } from "@tsz/shared";
import type { AdminWordV3, WordConcreteFormV3 } from "@tsz/types";
import { expandFormContents } from "@tsz/shared";

export type V3ReviewStatus =
  "draft" | "published" | "published_dirty" | "archived";

export interface V3ReviewModel {
  identity: {
    label: string;
    kindLabel: string;
    languageLabel: string;
  };
  state: {
    status: V3ReviewStatus;
    statusLabel: string;
    primaryAction: "edit" | "validate" | "none";
  };
  summary: {
    posCount: number;
    baseCount: number;
    formCount: number;
    pronunciationCount: number;
    meaningCount: number;
    sentenceCount: number;
    relationCount: number;
  };
}

/**
 * 原形的拼写身份：英美两侧规范化后拼在一起，common 视作两侧同值，
 * 好让「同一个词的多套变化范式」共用的原形只数一次。两侧都空的原形还没有
 * 身份，跟着后端 presentation 投影的口径一并跳过。
 */
function baseSpellingKey(form: WordConcreteFormV3): string | undefined {
  if (form.regional_variants.mode === "uk_us_many")
    return JSON.stringify([
      form.regional_variants.uk.map((row) => row.spelling.trim().toLowerCase()),
      form.regional_variants.us.map((row) => row.spelling.trim().toLowerCase())
    ]);
  const spellings =
    form.regional_variants.mode === "common"
      ? [
          form.regional_variants.common.spelling,
          form.regional_variants.common.spelling
        ]
      : [
          primaryRegionalVariant(form.regional_variants, "uk").spelling,
          primaryRegionalVariant(form.regional_variants, "us").spelling
        ];
  const key = spellings
    .map((spelling) => spelling.trim().toLowerCase())
    .join("|");
  return key === "|" ? undefined : key;
}

export function buildV3ReviewModel(
  word: AdminWordV3,
  t: CreationTranslation = creationDefaultT
): V3ReviewModel {
  const forms = expandFormContents(word.forms).pos.flatMap((pos) => pos.forms);
  const pronunciations = forms.flatMap((form) =>
    regionalVariants(form.regional_variants).flatMap(
      (row) => row.pronunciations
    )
  );
  const meanings = word.meanings.pos.flatMap((pos) => pos.meanings);
  const status: V3ReviewStatus =
    word.status === "archived"
      ? "archived"
      : word.status === "draft"
        ? "draft"
        : word.has_unpublished_changes
          ? "published_dirty"
          : "published";
  const state = {
    draft: {
      statusLabel: t("panel_draft"),
      primaryAction: "validate" as const
    },
    published: {
      statusLabel: t("panel_published"),
      primaryAction: "edit" as const
    },
    published_dirty: {
      statusLabel: t("creation_published_unpublished_changes"),
      primaryAction: "validate" as const
    },
    archived: {
      statusLabel: t("creation_trash"),
      primaryAction: "none" as const
    }
  }[status];
  return {
    identity: {
      label: word.presentation.label,
      kindLabel:
        word.kind === "phrase" ? t("creation_phrase") : t("creation_word"),
      languageLabel: t("creation_english_0e6e99")
    },
    state: { status, ...state },
    summary: {
      posCount: word.forms.pos.length,
      baseCount: new Set(
        forms
          .filter((form) => form.form_type === "base")
          .map(baseSpellingKey)
          .filter((key) => key !== undefined)
      ).size,
      formCount: forms.length,
      pronunciationCount: pronunciations.length,
      meaningCount: meanings.length,
      sentenceCount: meanings.reduce(
        (total, meaning) => total + meaning.sentences.length,
        0
      ),
      relationCount: meanings.reduce(
        (total, meaning) => total + meaning.relations.length,
        0
      )
    }
  };
}
