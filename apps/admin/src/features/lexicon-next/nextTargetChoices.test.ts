import { isSharedForms } from "@tsz/shared";
import {
  commonFormFixture,
  formsFixture
} from "@/features/dictionary/word-creation-v3/fixtures";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { emptyFormEditor } from "./FormsStep";
import type { NextEntry } from "@tsz/types";
import { expect, it } from "vitest";
import { nextTargetChoices } from "./nextTargetChoices";

it("uses the matching form binding when a region's binding order differs from its spellings", () => {
  const spelling = (id: string, spelling: string) => ({
    id,
    spelling,
    origin: "manual" as const,
    pronunciations: []
  });
  const binding = (id: string, content_slot_id: string) => ({
    id,
    content_slot_id,
    is_regular: false,
    pronunciations: []
  });
  const entry: NextEntry = {
    id: "word",
    kind: "word",
    target_language: "en",
    medium_locale: "zh-Hans",
    owner_id: "owner",
    revision: 3,
    updated_at: "2026-11-28T00:00:00Z",
    draft: {
      schema_version: 1,
      headword: "colour",
      forms: [],
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [
            {
              id: "gloss",
              locale: "zh-Hans",
              style: "definition",
              text: "颜色"
            }
          ],
          equivalents: []
        }
      ],
      form_editor: {
        forms_format: "shared_v1",
        contents: [
          {
            id: "content",
            dialect_rules: {
              spelling_mode: "distinguish",
              phonetic_mode: "distinguish"
            },
            regional_variants: {
              mode: "uk_us_many",
              uk: [
                spelling("colour-slot", "colour"),
                spelling("color-uk-slot", "color")
              ],
              us: [spelling("color-us-slot", "color")]
            }
          }
        ],
        pos: [
          {
            pos_id: "noun",
            pos: "noun",
            form_groups: [],
            forms: [
              {
                id: "base",
                form_type: "base",
                content_id: "content",
                regional_bindings: {
                  mode: "uk_us_many",
                  uk: [
                    binding("color-uk", "color-uk-slot"),
                    binding("colour-uk", "colour-slot")
                  ],
                  us: [binding("color-us", "color-us-slot")]
                }
              }
            ]
          }
        ]
      }
    }
  };
  expect(nextTargetChoices(entry, "colour", "en-GB", "zh-Hans", true)).toEqual([
    expect.objectContaining({
      target_variant_id: "colour-uk",
      target_dialect: "uk",
      gloss: "颜色"
    })
  ]);
});

it("only offers the bound meaning for dedicated forms in both target pickers", () => {
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [commonFormFixture({ spelling: "centre" })] })
  );
  if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
  const group = form_editor.pos[0]!.form_groups[0]!;
  const entry: NextEntry = {
    id: "word",
    kind: "word",
    target_language: "en",
    owner_id: "owner",
    revision: 3,
    updated_at: "2026-12-11T00:00:00Z",
    draft: {
      schema_version: 1,
      headword: "centre",
      forms: [],
      form_editor,
      meanings: ["location", "organisation"].map((id) => ({
        id,
        part_of_speech: form_editor.pos[0]!.pos,
        form_group_ids: id === "location" ? [group.id] : undefined,
        definitions: [
          {
            id: `gloss-${id}`,
            locale: "zh-Hans",
            style: "definition",
            text: id
          }
        ],
        equivalents: []
      }))
    }
  };
  const choices = (componentWords: boolean) =>
    nextTargetChoices(entry, "centre", "en-GB", "zh-Hans", componentWords).map(
      (choice) => choice.target_meaning_id
    );

  expect(choices(false)).toEqual(["location", "organisation"]);
  expect(choices(true)).toEqual(["location", "organisation"]);
  group.scope = "dedicated";
  expect(choices(false)).toEqual(["location"]);
  expect(choices(true)).toEqual(["location"]);
});

it("同形专用和普通原形各自绑定，不把其他词义专用原形挂到普通词形", () => {
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [commonFormFixture({ spelling: "cut" })] })
  );
  if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
  const pos = form_editor.pos[0]!;
  const dedicated = pos.form_groups[0]!;
  dedicated.scope = "dedicated";
  const regular = { ...pos.forms[0]!, id: "other-base" };
  pos.forms.push(regular);
  pos.form_groups.push({
    ...dedicated,
    id: "regular",
    scope: "general",
    members: [{ id: "other", form_id: regular.id }]
  });
  const entry: NextEntry = {
    id: "word",
    kind: "word",
    target_language: "en",
    owner_id: "owner",
    revision: 1,
    updated_at: "2026-12-11T00:00:00Z",
    draft: {
      schema_version: 1,
      headword: "cut",
      forms: [],
      form_editor,
      meanings: [
        {
          id: "other-meaning",
          part_of_speech: pos.pos,
          definitions: [],
          equivalents: []
        }
      ]
    }
  };
  expect(nextTargetChoices(entry, "cut", "en", "zh-Hans")).toMatchObject([
    { target_form_id: regular.id, target_base_form_id: regular.id }
  ]);
});

it("同形多义优先非空媒介语释义，其次译词、对应口音及通用英文，成分用词仍需中文", () => {
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [commonFormFixture({ spelling: "bank" })] })
  );
  if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
  const def = (locale: string, text: string) => ({
    locale,
    text,
    style: "definition" as const,
    id: locale + text
  });
  const entry: NextEntry = {
    id: "bank",
    kind: "word",
    target_language: "en",
    owner_id: "owner",
    revision: 1,
    updated_at: "2026-12-11T00:00:00Z",
    draft: {
      schema_version: 1,
      headword: "bank",
      forms: [],
      form_editor,
      meanings: [
        {
          id: "a",
          definitions: [def("zh-Hans", " ")],
          equivalents: [{ id: "x", locale: "zh-Hans", text: "银行" }]
        },
        {
          id: "b",
          definitions: [],
          equivalents: [{ id: "y", locale: "zh-Hans", text: "河岸" }]
        },
        {
          id: "c",
          definitions: [
            def("en", "common"),
            def("en-US", "American"),
            def("en-GB", "British")
          ],
          equivalents: []
        },
        {
          id: "d",
          definitions: [def("en-US", "US"), def("en", "shared")],
          equivalents: []
        },
        {
          id: "e",
          definitions: [def("zh-Hans", "金融机构")],
          equivalents: [{ id: "z", locale: "zh-Hans", text: "银行" }]
        }
      ].map((s) => ({ ...s, part_of_speech: form_editor.pos[0]!.pos }))
    }
  };
  const labels = (component = false) =>
    nextTargetChoices(entry, "bank", "en-GB", "zh-Hans", component).map(
      (v) => v.gloss
    );
  expect(labels()).toEqual(["银行", "河岸", "British", "shared", "金融机构"]);
  expect(labels(true)).toEqual(["银行", "河岸", "金融机构"]);
});
