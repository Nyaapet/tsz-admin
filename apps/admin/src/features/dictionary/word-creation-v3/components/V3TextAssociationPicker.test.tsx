import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { useState } from "react";

import type {
  GrammarFormLinkV3,
  PublishedSentenceTargetCandidateV3,
  DraftMeaningsStepContentWritableV3
} from "@tsz/types";
import {
  commonFormFixture as baseCommonFormFixture,
  formsFixture,
  ukUsFormFixture as baseUkUsFormFixture
} from "../fixtures";
import { readingRevision } from "@tsz/shared";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { V3TextAssociationPicker } from "./V3TextAssociationPicker";
import { V3GrammarFormPicker } from "./V3GrammarFormPicker";
const search = vi.fn();
const get = vi.fn();
const getPublication = vi.fn();
const dialectPreference = vi.hoisted(() => ({ value: "uk" as "uk" | "us" }));
const testReading = {
  id: "reading-give",
  dict_phonetic: "",
  actual_pron: "",
  synthesis: {
    alphabet: "ipa" as const,
    ipa: "ɡɪv",
    ups: "G IH V",
    uk: { ipa: "ɡɪv", ups: "G IH V" },
    us: { ipa: "ɡɪv", ups: "G IH V" }
  }
};
function commonFormFixture(
  input: Parameters<typeof baseCommonFormFixture>[0] = {}
) {
  return baseCommonFormFixture({ pronunciations: [testReading], ...input });
}
function ukUsFormFixture(
  input: Parameters<typeof baseUkUsFormFixture>[0] = {}
) {
  const form = baseUkUsFormFixture(input);
  form.regional_variants.uk.pronunciations = [testReading];
  form.regional_variants.us.pronunciations = [testReading];
  return form;
}
beforeEach(() => {
  dialectPreference.value = "uk";
  const word = {
    id: "entry-give",
    presentation: { label: "give" },
    forms: formsFixture({
      pos_id: "pos-give",
      pos: "verb",
      forms: [
        commonFormFixture({
          id: "form-give",
          variant_id: "variant-give",
          spelling: "give"
        })
      ]
    }),
    meanings: { pos: [], meaning_groups: [] }
  };
  get.mockResolvedValue({ word });
  getPublication.mockResolvedValue({ publication: { word } });
});
async function chooseReading() {
  const input = await screen.findByLabelText("英式具体读法");
  await waitFor(() => {
    fireEvent.mouseDown(input);
    expect(
      document.querySelector(
        '.ui-select-item-option[title="读法 1 · IPA · ɡɪv"]'
      )
    ).not.toBeNull();
  });
  fireEvent.click(
    document.querySelector(
      '.ui-select-item-option[title="读法 1 · IPA · ɡɪv"]'
    )!
  );
}
const readingReference = {
  uk: {
    pronunciation_id: testReading.id,
    alphabet: "ipa",
    locale: "en-GB",
    use_spelling: false,
    revision: readingRevision(testReading.synthesis, "en-GB", "common", "ipa")
  }
};
vi.mock("../api", () => ({
  createV3WordRequests: () => ({
    get: (id: string) => get(id),
    getPublication: (...args: unknown[]) => getPublication(...args),
    searchComponentTargets: (input: unknown) => search(input)
  })
}));
vi.mock("@/features/settings/useDialectPreference", () => ({
  useDialectPreference: () => ({ preference: dialectPreference.value })
}));
function giveEntryResponse() {
  return {
    total: 1,
    truncated: false,
    matches: [
      {
        entry_id: "entry-give",
        publication_id: "pub-give",
        pos_id: "pos-give",
        base_form_id: "form-give",
        headword: "give",
        kind: "word" as const,
        pos: "verb",
        matched_form_id: "form-give",
        matched_variant_id: "variant-give",
        matched_dialect: "common" as const,
        matched_form_type: "base" as const,
        component_usages: [],
        forms: [
          {
            form_id: "form-give",
            variant_id: "variant-give",
            form_type: "base" as const,
            spelling: "give",
            dialect: "common" as const,
            base_form_ids: ["form-give"]
          }
        ],
        matches: [],
        meanings: [
          {
            meaning_id: "meaning-give-1",
            publication_id: "pub-give",
            pos_id: "pos-give",
            base_form_id: "form-give",
            level: "A1",
            gloss: "给；交给"
          }
        ]
      }
    ]
  };
}

const segments = [
  { start: 0, end: 4, surface: "give" },
  { start: 8, end: 10, surface: "up" }
];
async function selectGive() {
  await waitFor(() => {
    fireEvent.click(document.querySelector(".ui-cascader-menu-item-content")!);
    expect(screen.getByText(/原形 give/)).toBeVisible();
  });
  fireEvent.click(
    screen.getByText(/原形 give/).closest(".ui-cascader-menu-item-content")!
  );
  fireEvent.click(
    (await screen.findByText("给；交给")).closest(
      ".ui-cascader-menu-item-content"
    )!
  );
}
it("语法结构选到词形先暂存，确认才绑定，无释义的词形也可选择", async () => {
  const response = giveEntryResponse();
  response.matches[0]!.meanings = [];
  search.mockResolvedValue(response);
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  await waitFor(() => {
    fireEvent.click(document.querySelector(".ui-cascader-menu-item-content")!);
    expect(screen.getByText(/原形 give/)).toBeVisible();
  });
  fireEvent.click(
    screen.getByText(/原形 give/).closest(".ui-cascader-menu-item-content")!
  );
  expect(onSelect).not.toHaveBeenCalled();
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith({
    id: expect.any(String),
    source_segments: [segments[0]],
    target_word_id: "entry-give",
    target_publication_id: "pub-give",
    target_pos_id: "pos-give",
    target_form_id: "form-give",
    target_variant_id: "variant-give",
    target_dialect: "common",
    reading_reference: readingReference
  });
  expect(screen.queryByText("暂无可关联词义")).toBeNull();
});

it("新词形关联取消不提交，并清除待确认状态", async () => {
  search.mockResolvedValue(giveEntryResponse());
  const onSelect = vi.fn();
  const onCancel = vi.fn();
  const onPendingChange = vi.fn();
  // 等候选加载和 Cascader 初始化 effect 完成，避免首次点击被初始化重置。
  await act(async () => {
    render(
      <V3GrammarFormPicker
        kind="word"
        segments={[segments[0]!]}
        onSelect={onSelect}
        onCancel={onCancel}
        onPendingChange={onPendingChange}
      />
    );
  });
  expect(screen.getByRole("button", { name: "确认词形关联" })).toBeDisabled();
  fireEvent.click(await screen.findByText("give · 动词"));
  fireEvent.click(await screen.findByText("原形 give · 英美通用"));
  expect(onSelect).not.toHaveBeenCalled();
  expect(onPendingChange).toHaveBeenLastCalledWith(true);
  await chooseReading();
  expect(screen.getByRole("button", { name: "确认词形关联" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "取消词形关联" }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onSelect).not.toHaveBeenCalled();
  expect(onPendingChange).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole("button", { name: "确认词形关联" })).toBeDisabled();
});

it("语法结构可关联当前未保存词形，服务端没有候选也可选择", async () => {
  search.mockResolvedValue({ total: 0, truncated: false, matches: [] });
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      wordId="entry-job"
      forms={formsFixture({
        pos_id: "pos-job",
        forms: [
          commonFormFixture({
            id: "form-job",
            variant_id: "variant-job",
            spelling: "job"
          })
        ]
      })}
      segments={[{ start: 2, end: 5, surface: "job" }]}
      onSelect={onSelect}
    />
  );
  await waitFor(() => {
    fireEvent.click(screen.getByText(/job.*当前词条/));
    expect(screen.getByText("原形 job · 英美通用")).toBeVisible();
  });
  fireEvent.click(screen.getByText("原形 job · 英美通用"));
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith({
    id: expect.any(String),
    source_segments: [{ start: 2, end: 5, surface: "job" }],
    target_word_id: "entry-job",
    target_pos_id: "pos-job",
    target_form_id: "form-job",
    target_variant_id: "variant-job",
    target_dialect: "common",
    reading_reference: readingReference
  });
  expect(screen.queryByText("没有匹配的词形")).toBeNull();
});

it("语法结构搜索包含其他词条的已保存草稿", async () => {
  const candidate = draftify(giveEntryResponse().matches[0]!);
  search.mockImplementation((input) =>
    Promise.resolve({
      total: input.include_drafts ? 1 : 0,
      truncated: false,
      matches: input.include_drafts ? [candidate] : []
    })
  );
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  await waitFor(() => {
    fireEvent.click(screen.getByText("give · 动词（草稿）"));
    expect(screen.getByText("原形 give · 英美通用")).toBeVisible();
  });
  fireEvent.click(screen.getByText("原形 give · 英美通用"));
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({ target_word_id: "entry-give" })
  );
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
});

it("当前词条只展示编辑中的词形，不重复展示已保存草稿或旧发布版本", async () => {
  const published = giveEntryResponse().matches[0]!;
  search.mockResolvedValue({
    total: 3,
    truncated: false,
    matches: [
      published,
      draftify(published),
      { ...published, entry_id: "entry-other", headword: "other give" }
    ]
  });
  const forms = formsFixture({
    pos_id: "pos-give",
    pos: "verb",
    forms: [
      commonFormFixture({
        id: "form-new",
        variant_id: "variant-new",
        spelling: "give"
      })
    ]
  });
  const props = {
    kind: "word" as const,
    wordId: "entry-give",
    forms,
    segments: [segments[0]!],
    onSelect: vi.fn()
  };
  const { rerender } = render(<V3GrammarFormPicker {...props} />);
  await screen.findByText("other give · 动词");
  expect(screen.queryByText("give · 动词")).toBeNull();
  expect(screen.queryByText("give · 动词（草稿）")).toBeNull();
  await waitFor(() => {
    fireEvent.click(screen.getByText(/give.*当前词条/));
    expect(screen.getByText("原形 give · 英美通用")).toBeVisible();
  });
  fireEvent.click(screen.getByText("原形 give · 英美通用"));
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(props.onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      target_word_id: "entry-give",
      target_form_id: "form-new",
      target_variant_id: "variant-new"
    })
  );
  expect(props.onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
  rerender(<V3GrammarFormPicker {...props} forms={{ pos: [] }} />);
  expect(screen.queryByText(/当前词条/)).toBeNull();
  expect(screen.getByText("other give · 动词")).toBeVisible();
});

it("同拼写、不同音标的 job/Job 各显示一条英美通用，关联沿用方言偏好", async () => {
  search.mockResolvedValue({ total: 0, truncated: false, matches: [] });
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      wordId="entry-job"
      forms={formsFixture({
        pos_id: "pos-job",
        dialect_rules: {
          spelling_mode: "unified",
          phonetic_mode: "distinguish"
        },
        forms: [
          ukUsFormFixture({
            id: "form-job",
            uk: { id: "job-uk", spelling: "job" },
            us: { id: "job-us", spelling: "job" }
          }),
          ukUsFormFixture({
            id: "form-Job",
            uk: { id: "Job-uk", spelling: "Job" },
            us: { id: "Job-us", spelling: "Job" }
          })
        ]
      })}
      segments={[{ start: 0, end: 3, surface: "job" }]}
      onSelect={onSelect}
    />
  );
  await waitFor(() => {
    fireEvent.click(screen.getByText(/job.*当前词条/));
    expect(screen.getByText("原形 job · 英美通用")).toBeVisible();
  });
  expect(screen.getAllByText("原形 job · 英美通用")).toHaveLength(1);
  expect(screen.getAllByText("原形 Job · 英美通用")).toHaveLength(1);
  expect(screen.queryByText(/原形 [jJ]ob · (英式|美式)/)).toBeNull();
  fireEvent.click(screen.getByText("原形 job · 英美通用"));
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      target_form_id: "form-job",
      target_variant_id: "job-uk",
      target_dialect: "uk"
    })
  );
});

it.each([
  ["en-US", "uk", "us"],
  ["en-GB", "us", "uk"]
] as const)(
  "固定 %s 试听时，同拼写词形采用音色口音而非账号 %s 偏好",
  async (locale, preference, dialect) => {
    dialectPreference.value = preference;
    const form = ukUsFormFixture({
      id: "form-give",
      uk: { id: "give-uk", spelling: "give" },
      us: { id: "give-us", spelling: "give" }
    });
    form.regional_variants.uk.pronunciations = [
      { ...testReading, id: "reading-uk" }
    ];
    form.regional_variants.us.pronunciations = [
      { ...testReading, id: "reading-us" }
    ];
    getPublication.mockResolvedValue({
      publication: {
        word: {
          forms: formsFixture({ pos_id: "pos-give", forms: [form] }),
          meanings: { pos: [], meaning_groups: [] }
        }
      }
    });
    const response = giveEntryResponse();
    const candidate: PublishedSentenceTargetCandidateV3 = response.matches[0]!;
    const base = candidate.forms[0]!;
    candidate.forms = [
      { ...base, variant_id: "give-uk", dialect: "uk" },
      { ...base, variant_id: "give-us", dialect: "us" }
    ];
    search.mockResolvedValue(response);
    const onSelect = vi.fn();
    render(
      <V3GrammarFormPicker
        kind="word"
        locale={locale}
        segments={[segments[0]!]}
        onSelect={onSelect}
      />
    );
    await waitFor(() => {
      fireEvent.click(
        document.querySelector(".ui-cascader-menu-item-content")!
      );
      expect(screen.getByText("原形 give · 英美通用")).toBeVisible();
    });
    fireEvent.click(screen.getByText("原形 give · 英美通用"));
    const label = dialect === "uk" ? "英式具体读法" : "美式具体读法";
    const otherLabel = dialect === "uk" ? "美式具体读法" : "英式具体读法";
    await waitFor(() => {
      fireEvent.mouseDown(screen.getByLabelText(label));
      expect(
        document.querySelector(
          '.ui-select-item-option[title="读法 1 · IPA · ɡɪv"]'
        )
      ).not.toBeNull();
    });
    fireEvent.click(
      document.querySelector(
        '.ui-select-item-option[title="读法 1 · IPA · ɡɪv"]'
      )!
    );
    expect(screen.queryByLabelText(otherLabel)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        target_variant_id: `give-${dialect}`,
        target_dialect: dialect,
        reading_reference: {
          [dialect]: expect.objectContaining({
            pronunciation_id: `reading-${dialect}`,
            locale,
            alphabet: "ipa"
          })
        }
      })
    );
  }
);

it("远端同拼写词形合并回显，保留已关联的美式变体；不同拼写仍区分", async () => {
  const published = giveEntryResponse().matches[0]!;
  const base = published.forms[0]!;
  const candidate: PublishedSentenceTargetCandidateV3 = {
    ...published,
    forms: [
      { ...base, variant_id: "give-uk", dialect: "uk" },
      { ...base, variant_id: "give-us", dialect: "us" },
      {
        ...base,
        form_id: "form-centre",
        variant_id: "centre-uk",
        spelling: "centre",
        dialect: "uk"
      },
      {
        ...base,
        form_id: "form-centre",
        variant_id: "centre-us",
        spelling: "center",
        dialect: "us"
      }
    ]
  };
  search.mockResolvedValue({
    total: 1,
    truncated: false,
    matches: [candidate]
  });
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      segments={[segments[0]!]}
      selected={{
        id: "link-give",
        source_segments: [segments[0]!],
        target_word_id: "entry-give",
        target_publication_id: "pub-give",
        target_pos_id: "pos-give",
        target_form_id: "form-give",
        target_variant_id: "give-us",
        target_dialect: "us"
      }}
      onSelect={onSelect}
    />
  );
  const form = await screen.findByText("原形 give · 英美通用");
  expect(screen.getAllByText("原形 give · 英美通用")).toHaveLength(1);
  expect(screen.queryByText("原形 give · 英式")).toBeNull();
  expect(screen.queryByText("原形 give · 美式")).toBeNull();
  expect(screen.getByText("原形 centre · 英式")).toBeVisible();
  expect(screen.getByText("原形 center · 美式")).toBeVisible();
  expect(screen.getByText("已关联 · 英美通用")).toBeVisible();
  expect(form.closest(".ui-cascader-menu-item")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  fireEvent.click(form);
  expect(onSelect).not.toHaveBeenCalled();
});

it.each(["uk", "us"] as const)(
  "当前未保存词形按归一化词面匹配，合并显示后保留已关联 %s 变体身份",
  async (dialect) => {
    search.mockResolvedValue({ total: 0, truncated: false, matches: [] });
    const onSelect = vi.fn();
    render(
      <V3GrammarFormPicker
        kind="word"
        wordId="entry-job"
        forms={formsFixture({
          pos_id: "pos-job",
          forms: [
            commonFormFixture({ spelling: "job" }),
            ukUsFormFixture({
              id: "form-jobs",
              form_type: "plural",
              uk: { id: "variant-uk", spelling: "jobs" },
              us: { id: "variant-us", spelling: "jobs" }
            })
          ]
        })}
        segments={[{ start: 0, end: 4, surface: "ＪＯＢＳ" }]}
        selected={{
          id: "link-jobs",
          source_segments: [{ start: 0, end: 4, surface: "ＪＯＢＳ" }],
          target_word_id: "entry-job",
          target_pos_id: "pos-job",
          target_form_id: "form-jobs",
          target_variant_id: `variant-${dialect}`,
          target_dialect: dialect
        }}
        onSelect={onSelect}
      />
    );
    await waitFor(() => {
      fireEvent.click(screen.getByText(/当前词条/));
      expect(screen.getByText("复数 jobs · 英美通用")).toBeVisible();
    });
    expect(screen.queryByText("原形 job · 英美通用")).toBeNull();
    const form = screen.getByText("复数 jobs · 英美通用");
    expect(form.closest(".ui-cascader-menu-item")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    fireEvent.click(form);
    expect(onSelect).not.toHaveBeenCalled();
  }
);

it("已关联当前词条从编辑中词形回显，不再读取服务端旧草稿", async () => {
  search.mockResolvedValue({ total: 0, truncated: false, matches: [] });
  get.mockClear();
  get.mockRejectedValue(new Error("当前未保存词形不在服务端草稿中"));
  const selected: GrammarFormLinkV3 = {
    id: "link-job",
    source_segments: [{ start: 2, end: 5, surface: "job" }],
    target_word_id: "entry-job",
    target_pos_id: "pos-job",
    target_form_id: "form-job",
    target_variant_id: "variant-job",
    target_dialect: "common"
  };
  render(
    <V3GrammarFormPicker
      kind="word"
      wordId="entry-job"
      forms={formsFixture({
        pos_id: "pos-job",
        forms: [
          commonFormFixture({
            id: "form-job",
            variant_id: "variant-job",
            spelling: "job"
          })
        ]
      })}
      segments={selected.source_segments}
      selected={selected}
      onSelect={vi.fn()}
    />
  );
  const form = await screen.findByText("原形 job · 英美通用");
  expect(form.closest(".ui-cascader-menu-item")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  expect(screen.getAllByText("原形 job · 英美通用")).toHaveLength(1);
  expect(get).not.toHaveBeenCalled();
});

it("已有发布版自关联仍回显，确认后可切换为当前编辑词形", async () => {
  search.mockResolvedValue(giveEntryResponse());
  const onSelect = vi.fn();
  render(
    <V3GrammarFormPicker
      kind="word"
      wordId="entry-give"
      forms={formsFixture({
        pos_id: "pos-give",
        pos: "verb",
        forms: [
          commonFormFixture({
            id: "form-new",
            variant_id: "variant-new",
            spelling: "give"
          })
        ]
      })}
      segments={[segments[0]!]}
      selected={{
        id: "link-old",
        source_segments: [segments[0]!],
        target_word_id: "entry-give",
        target_publication_id: "pub-give",
        target_pos_id: "pos-give",
        target_form_id: "form-give",
        target_variant_id: "variant-give",
        target_dialect: "common"
      }}
      onSelect={onSelect}
    />
  );
  const selectedForm = await screen.findByText("原形 give · 英美通用");
  expect(selectedForm.closest(".ui-cascader-menu-item")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  fireEvent.click(selectedForm);
  expect(onSelect).not.toHaveBeenCalled();
  await waitFor(() => {
    fireEvent.click(screen.getByText("give · 动词（当前词条）"));
    expect(
      screen.getByText("原形 give · 英美通用").closest(".ui-cascader-menu-item")
    ).toHaveAttribute("aria-checked", "false");
  });
  fireEvent.click(screen.getByText("原形 give · 英美通用"));
  expect(onSelect).not.toHaveBeenCalled();
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      target_word_id: "entry-give",
      target_form_id: "form-new",
      target_variant_id: "variant-new"
    })
  );
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
});

it.each(["pub-give", undefined])(
  "已关联词形仍查询列表并回显当前选择（%s）",
  async (publicationId) => {
    const response = giveEntryResponse();
    search.mockClear();
    search.mockResolvedValue({
      ...response,
      matches: publicationId
        ? response.matches.map((candidate) => ({
            ...candidate,
            meanings: []
          }))
        : []
    });
    get.mockResolvedValue({
      word: {
        id: "entry-give",
        presentation: { label: "give" },
        forms: {
          pos: [
            {
              pos_id: "pos-give",
              pos: "verb",
              form_groups: [],
              forms: [
                {
                  id: "form-give",
                  form_type: "base",
                  regional_variants: {
                    mode: "common",
                    common: {
                      id: "variant-give",
                      dialect: "common",
                      spelling: "give",
                      pronunciations: [testReading]
                    }
                  }
                }
              ]
            }
          ]
        }
      }
    });
    const onSelect = vi.fn();
    render(
      <V3GrammarFormPicker
        kind="word"
        segments={[segments[0]!]}
        selected={{
          id: "link-give",
          source_segments: [segments[0]!],
          target_word_id: "entry-give",
          target_publication_id: publicationId,
          target_pos_id: "pos-give",
          target_form_id: "form-give",
          target_variant_id: "variant-give",
          target_dialect: "common"
        }}
        onSelect={onSelect}
      />
    );
    await waitFor(() =>
      expect(search).toHaveBeenCalledWith(
        expect.objectContaining({
          q: "give",
          kind: "word"
        })
      )
    );
    expect(search.mock.lastCall?.[0]).toHaveProperty("include_drafts", true);
    expect(screen.queryByText("显示草稿候选")).toBeNull();
    const form = await screen.findByText(/原形 give/);
    expect(form.closest(".ui-cascader-menu-item")).toHaveAttribute(
      "aria-checked",
      "true"
    );
    fireEvent.click(form);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByText("给；交给")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "清除关联" }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("确认后清除原关联")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "取消词形关联" }));
    expect(onSelect).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.getByText(/原形 give/).closest(".ui-cascader-menu-item")
      ).toHaveAttribute("aria-checked", "true")
    );
    fireEvent.click(screen.getByRole("button", { name: "清除关联" }));
    fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
    expect(onSelect).toHaveBeenCalledWith(undefined);
  }
);

it("切换词形暂存到确认，取消保留原关联，重复确认当前词形不提交", async () => {
  const response = giveEntryResponse();
  const alternative = {
    ...response.matches[0]!.forms[0]!,
    variant_id: "variant-give-us",
    dialect: "us" as const
  };
  search.mockResolvedValue({
    ...response,
    matches: response.matches.map((candidate) => ({
      ...candidate,
      forms: [...candidate.forms, alternative]
    }))
  });
  const original: GrammarFormLinkV3 = {
    id: "link-give",
    source_segments: [segments[0]!],
    target_word_id: "entry-give",
    target_publication_id: "pub-give",
    target_pos_id: "pos-give",
    target_form_id: "form-give",
    target_variant_id: "variant-give",
    target_dialect: "common"
  };
  getPublication.mockResolvedValue({
    publication: {
      word: {
        id: "entry-give",
        presentation: { label: "give" },
        meanings: { pos: [], meaning_groups: [] },
        forms: formsFixture({
          pos_id: "pos-give",
          pos: "verb",
          forms: [
            ukUsFormFixture({
              id: "form-give",
              uk: { id: "variant-give", spelling: "give" },
              us: { id: "variant-give-us", spelling: "give" }
            })
          ]
        })
      }
    }
  });
  const onSelect = vi.fn();
  function Host() {
    const [selected, setSelected] = useState<GrammarFormLinkV3 | undefined>(
      original
    );
    return (
      <V3GrammarFormPicker
        kind="word"
        segments={original.source_segments}
        selected={selected}
        onSelect={(next) => {
          onSelect(next);
          setSelected(next);
        }}
      />
    );
  }
  render(<Host />);
  const alternativeLabel = await screen.findByText("原形 give · 美式");
  fireEvent.click(alternativeLabel);
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.getByText("待确认 · 美式")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "取消词形关联" }));
  expect(onSelect).not.toHaveBeenCalled();
  expect(screen.getByText("已关联 · 英美通用")).toBeVisible();
  expect(
    screen.getByText("原形 give · 英美通用").closest(".ui-cascader-menu-item")
  ).toHaveAttribute("aria-checked", "true");
  fireEvent.click(alternativeLabel);
  await chooseReading();
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  await waitFor(() =>
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        source_segments: original.source_segments,
        target_word_id: "entry-give",
        target_publication_id: "pub-give",
        target_form_id: "form-give",
        target_variant_id: "variant-give-us",
        target_dialect: "us"
      })
    )
  );
  expect(screen.getByText("已关联 · 美式")).toBeVisible();
  expect(alternativeLabel.closest(".ui-cascader-menu-item")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  fireEvent.click(alternativeLabel);
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledTimes(1);
});

it.each(["word", "phrase"] as const)(
  "释义允许直接关联当前草稿 %s，不提供待关联入口",
  async (kind) => {
    const response = kind === "word" ? giveEntryResponse() : phraseResponse();
    const candidate = response.matches[0]!;
    search.mockResolvedValue({
      ...response,
      matches: [
        {
          ...draftify(candidate),
          meanings: candidate.meanings.map((meaning) => ({
            ...draftify(meaning),
            component_usages: []
          }))
        }
      ]
    });
    const onSelect = vi.fn();
    render(
      <V3TextAssociationPicker
        kind={kind}
        wordId={candidate.entry_id}
        segments={kind === "word" ? [segments[0]!] : segments}
        onSelect={onSelect}
      />
    );
    await waitFor(() => {
      fireEvent.click(column(0).getByText(candidate.headword, { exact: true }));
      expect(column(1).getByText(`原形 ${candidate.headword}`)).toBeVisible();
    });
    fireEvent.click(column(1).getByText(`原形 ${candidate.headword}`));
    fireEvent.click(column(2).getByText(candidate.meanings[0]!.gloss));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        target_word_id: candidate.entry_id,
        target_meaning_id: candidate.meanings[0]!.meaning_id,
        source_segments: kind === "word" ? [segments[0]!] : segments
      })
    );
    expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
      "target_publication_id"
    );
    expect(onSelect.mock.lastCall![0]).not.toHaveProperty("via_phrase");
    expect(screen.queryByText(/待关联/)).not.toBeInTheDocument();
  }
);

it("自关联不展示旧发布词义，但其他词条仍可选择发布内容", async () => {
  const response = giveEntryResponse();
  const published = response.matches[0]!;
  const current = {
    ...draftify(published),
    meanings: published.meanings.map(draftify)
  };
  search.mockResolvedValue({
    ...response,
    matches: [
      {
        ...published,
        meanings: [
          {
            ...published.meanings[0]!,
            meaning_id: "removed-meaning",
            gloss: "草稿已删除的词义"
          }
        ]
      },
      current,
      { ...published, entry_id: "other-give", headword: "另一个 give" }
    ]
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="word"
      wordId="entry-give"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  await selectGive();
  expect(screen.queryByText("草稿已删除的词义")).not.toBeInTheDocument();
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
  fireEvent.click(column(0).getByText("另一个 give", { exact: true }));
  fireEvent.click(column(1).getByText("原形 give", { exact: true }));
  fireEvent.click(column(2).getByText("给；交给"));
  expect(onSelect.mock.lastCall![0].target_publication_id).toBe("pub-give");
});

it.each(["meaning", "variant", "binding"] as const)(
  "自关联按当前未保存的 %s 变化过滤候选，恢复后可选择",
  async (change) => {
    const response = giveEntryResponse();
    const candidate = response.matches[0]!;
    search.mockResolvedValue({
      ...response,
      matches: [
        { ...draftify(candidate), meanings: candidate.meanings.map(draftify) }
      ]
    });
    const forms = formsFixture({
      pos_id: "pos-give",
      pos: "verb",
      forms: [
        commonFormFixture({
          id: "form-give",
          variant_id: "variant-give",
          spelling: "give"
        })
      ]
    });
    const meanings: DraftMeaningsStepContentWritableV3 = {
      meaning_groups: [],
      pos: [
        {
          pos_id: "pos-give",
          grammar_structures: [],
          meanings: [
            {
              id: "meaning-give-1",
              sub_pos: "",
              level: "A1",
              depends_on_context: false,
              sentences: [],
              relations: [],
              definitions: [
                {
                  id: "definition-give",
                  level: "A1",
                  definition_mode: "zh_definition",
                  content_id: "content-give",
                  content: { version: 2, text: "本地更新词义", annotations: [] }
                }
              ]
            }
          ]
        }
      ]
    };
    const editedForms = structuredClone(forms);
    const editedMeanings = structuredClone(meanings);
    if (change === "meaning") editedMeanings.pos[0]!.meanings = [];
    if (change === "variant") {
      const variant = editedForms.pos[0]!.forms[0]!.regional_variants;
      if (variant.mode === "common") variant.common.id = "replacement-variant";
    }
    if (change === "binding")
      editedForms.pos[0]!.form_groups[0]!.scope = "dedicated";
    const onSelect = vi.fn();
    const { rerender } = render(
      <V3TextAssociationPicker
        kind="word"
        wordId="entry-give"
        forms={editedForms}
        meanings={editedMeanings}
        segments={[segments[0]!]}
        onSelect={onSelect}
      />
    );
    if (change === "variant") {
      expect(await screen.findByText("没有匹配的词条")).toBeVisible();
    } else {
      await waitFor(() =>
        expect(
          document.querySelector(".ui-cascader-menu-item-content")
        ).not.toBeNull()
      );
      fireEvent.click(
        document.querySelector(".ui-cascader-menu-item-content")!
      );
      const row = screen.queryByText("原形 give", { exact: true });
      if (row) fireEvent.click(row);
    }
    expect(screen.queryByText("本地更新词义")).not.toBeInTheDocument();
    expect(screen.queryByText("给；交给")).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
    rerender(
      <V3TextAssociationPicker
        kind="word"
        wordId="entry-give"
        forms={forms}
        meanings={meanings}
        segments={[segments[0]!]}
        onSelect={onSelect}
      />
    );
    fireEvent.click(column(0).getByText("give", { exact: true }));
    fireEvent.click(column(1).getByText("原形 give", { exact: true }));
    fireEvent.click(column(2).getByText("本地更新词义"));
    expect(onSelect.mock.lastCall![0].target_gloss).toBe("本地更新词义");
    expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
      "target_publication_id"
    );
  }
);

it("关联单词只查询并展示单词，保留稳定目标身份", async () => {
  search.mockResolvedValue({
    ...giveEntryResponse(),
    matches: [...giveEntryResponse().matches, ...phraseResponse().matches]
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  await selectGive();
  expect(search).toHaveBeenCalledWith(
    expect.objectContaining({
      q: "give",
      kind: "word",
      match: "exact"
    })
  );
  expect(
    screen.queryByText("give up", { exact: true })
  ).not.toBeInTheDocument();
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      source_segments: [segments[0]],
      target_word_id: "entry-give",
      target_meaning_id: "meaning-give-1"
    })
  );
  expect(onSelect.mock.lastCall![0].via_phrase).toBeUndefined();
});
function phraseResponse() {
  const word = giveEntryResponse().matches[0]!;
  const component = {
    state: "resolved" as const,
    id: "component",
    literal: "give",
    target_word_id: "entry-give",
    target_publication_id: "pub-give",
    target_pos_id: "pos-give",
    target_base_form_id: "form-give",
    target_form_id: "form-give",
    target_variant_id: "variant-give",
    target_meaning_id: "meaning-give-1",
    target_dialect: "common" as const,
    target_form_type: "base" as const,
    target_headword: "give",
    target_gloss: "给；交给"
  };
  const phrase = {
    ...word,
    entry_id: "phrase",
    publication_id: "phrase-pub",
    kind: "phrase" as const,
    headword: "give up",
    forms: word.forms.map((form) => ({ ...form, spelling: "give up" })),
    meanings: [
      {
        ...word.meanings[0]!,
        meaning_id: "phrase-meaning",
        publication_id: "phrase-pub",
        gloss: "放弃",
        component_usages: [component]
      }
    ]
  };
  // 同一短语的英美命中携带相同释义级成分，不应重复渲染入口。
  return {
    total: 2,
    truncated: false,
    matches: [
      { ...phrase, matched_dialect: "uk" as const },
      { ...phrase, matched_dialect: "us" as const }
    ]
  };
}

function column(index: number) {
  return within(
    document.querySelectorAll<HTMLElement>(".ui-cascader-menu")[index]!
  );
}

async function selectPhrase(gloss = "放弃") {
  await waitFor(() => {
    fireEvent.click(column(0).getByText("give up", { exact: true }));
    expect(column(1).getByText("原形 give up")).toBeVisible();
  });
  fireEvent.click(column(1).getByText("原形 give up"));
  fireEvent.click(column(2).getByText(gloss));
}

it("短语直接选择词形词义，已关联后只能查看和清除", async () => {
  search.mockResolvedValue(phraseResponse());
  const onSelect = vi.fn();
  const { rerender } = render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  await selectPhrase();
  expect(document.querySelectorAll(".ui-cascader-menu")).toHaveLength(3);
  expect(onSelect).toHaveBeenLastCalledWith(
    expect.objectContaining({
      source_segments: segments,
      target_word_id: "phrase",
      target_publication_id: "phrase-pub",
      target_meaning_id: "phrase-meaning"
    })
  );
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty("via_phrase");
  search.mockClear();
  rerender(
    <V3TextAssociationPicker
      kind="phrase"
      key="reopen"
      segments={segments}
      selected={onSelect.mock.lastCall![0]}
      onSelect={onSelect}
    />
  );
  expect(screen.getByText(/已关联：/)).toHaveTextContent("已关联：give up");
  expect(screen.getByText(/已关联：/)).toBeVisible();
  expect(search).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("清除关联"));
  expect(onSelect).toHaveBeenLastCalledWith(undefined);
});

it("关联短语不依赖成分用词，只检索短语且包含草稿", async () => {
  const response = phraseResponse();
  response.matches.forEach((candidate) =>
    candidate.meanings.forEach((meaning) => {
      meaning.component_usages = [];
    })
  );
  search.mockClear();
  search.mockResolvedValue({
    ...response,
    matches: [...giveEntryResponse().matches, ...response.matches]
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  await selectPhrase();
  expect(search).toHaveBeenCalledTimes(1);
  expect(search).toHaveBeenCalledWith(
    expect.objectContaining({
      q: "give up",
      kind: "phrase",
      match: "exact",
      include_drafts: true
    })
  );
  expect(
    column(0).queryByText("give", { exact: true })
  ).not.toBeInTheDocument();
  expect(onSelect.mock.lastCall![0].target_word_id).toBe("phrase");
  expect(screen.queryByText(/待关联/)).not.toBeInTheDocument();
});

it("短语查询失败不提交关联，可原位重试后继续选择", async () => {
  search.mockRejectedValue(new Error("offline"));
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  await screen.findByRole("button", { name: "重新加载" });
  expect(onSelect).not.toHaveBeenCalled();
  search.mockResolvedValue(phraseResponse());
  fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
  await selectPhrase();
  expect(onSelect.mock.lastCall![0].target_meaning_id).toBe("phrase-meaning");
});

it("多个短语词义保留所选词义身份，不转关联到同名成分", async () => {
  const response = phraseResponse();
  for (const candidate of response.matches) {
    candidate.meanings.push({
      ...candidate.meanings[0]!,
      meaning_id: "second-meaning",
      gloss: "交出"
    });
  }
  search.mockResolvedValue(response);
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  await selectPhrase("交出");
  expect(onSelect.mock.lastCall![0]).toMatchObject({
    target_word_id: "phrase",
    target_meaning_id: "second-meaning"
  });
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty("via_phrase");
});

function draftify<T extends { publication_id?: string }>(
  value: T
): Omit<T, "publication_id"> {
  const { publication_id: omitted, ...rest } = value;
  void omitted;
  return rest;
}

it("草稿候选带「草稿」标记，选中后的关联不带发布版本", async () => {
  const response = giveEntryResponse();
  const candidate = draftify(response.matches[0]!);
  search.mockResolvedValue({
    ...response,
    matches: [{ ...candidate, meanings: candidate.meanings.map(draftify) }]
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  expect(await screen.findByText("草稿")).toBeVisible();
  await selectGive();
  expect(onSelect).toHaveBeenCalledWith(
    expect.objectContaining({
      target_word_id: "entry-give",
      target_meaning_id: "meaning-give-1"
    })
  );
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
});

it("已关联到草稿目标时在已关联视图里标出草稿", () => {
  render(
    <V3TextAssociationPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={vi.fn()}
      selected={{
        id: "link-1",
        source_segments: [segments[0]!],
        target_word_id: "entry-give",
        target_pos_id: "pos-give",
        target_base_form_id: "form-give",
        target_form_id: "form-give",
        target_variant_id: "variant-give",
        target_meaning_id: "meaning-give-1",
        target_headword: "give",
        target_gloss: "给；交给"
      }}
    />
  );
  expect(screen.getByText(/已关联：/)).toHaveTextContent(
    "已关联：give · 给；交给（草稿）"
  );
  expect(screen.getByText(/已关联：/)).toBeVisible();
});

it("还没保存词义的草稿列成禁用行并说明原因", async () => {
  const response = giveEntryResponse();
  const candidate = draftify(response.matches[0]!);
  search.mockResolvedValue({
    ...response,
    matches: [{ ...candidate, meanings: [] }]
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="word"
      segments={[segments[0]!]}
      onSelect={onSelect}
    />
  );
  const row = await screen.findByText("give（暂无词义）");
  expect(row).toBeVisible();
  expect(screen.getByText("草稿")).toBeVisible();
  expect(row.closest(".ui-cascader-menu-item")?.className).toContain(
    "ui-cascader-menu-item-disabled"
  );
  expect(screen.queryByText("没有匹配的词条")).not.toBeInTheDocument();
  fireEvent.click(row);
  expect(onSelect).not.toHaveBeenCalled();
});

it("草稿短语直接关联，不写发布版本或成分来源", async () => {
  const response = phraseResponse();
  search.mockResolvedValue({
    ...response,
    matches: response.matches.map((candidate) => ({
      ...draftify(candidate),
      meanings: candidate.meanings.map(draftify)
    }))
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  await selectPhrase();
  expect(column(0).getByText("草稿")).toBeVisible();
  expect(onSelect.mock.lastCall![0]).toMatchObject({
    target_word_id: "phrase",
    target_meaning_id: "phrase-meaning"
  });
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty(
    "target_publication_id"
  );
  expect(onSelect.mock.lastCall![0]).not.toHaveProperty("via_phrase");
});

it("短语后页词义可直接关联，翻页仍包含草稿", async () => {
  search.mockClear();
  search.mockImplementation(async (input) => {
    const response = phraseResponse();
    if (!input.cursor)
      return { ...response, next_cursor: "page-2", truncated: true };
    return {
      ...response,
      matches: response.matches.map((candidate) => ({
        ...candidate,
        meanings: [
          {
            ...candidate.meanings[0]!,
            meaning_id: "later-meaning",
            gloss: "后页词义"
          }
        ]
      }))
    };
  });
  const onSelect = vi.fn();
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={onSelect}
    />
  );
  fireEvent.click(await screen.findByRole("button", { name: /加载更多/ }));
  await waitFor(() =>
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: "page-2", include_drafts: true })
    )
  );
  await selectPhrase("后页词义");
  expect(onSelect.mock.lastCall![0]).toMatchObject({
    target_word_id: "phrase",
    target_meaning_id: "later-meaning"
  });
});

it.each(["word", "phrase"] as const)(
  "%s 关联按词形筛选：通用全义、专用多义、同拼写不串组",
  async (kind) => {
    const candidate: PublishedSentenceTargetCandidateV3 = {
      ...giveEntryResponse().matches[0]!,
      meanings: [
        ...giveEntryResponse().matches[0]!.meanings,
        ...[2, 3].map((index) => ({
          ...giveEntryResponse().matches[0]!.meanings[0]!,
          meaning_id: `meaning-give-${index}`,
          gloss: `专用词义 ${index}`
        }))
      ]
    };
    const general = candidate.forms[0]!;
    general.allowed_meaning_ids = candidate.meanings.map(
      (meaning) => meaning.meaning_id
    );
    candidate.forms.push(
      {
        ...general,
        form_id: "dedicated-form",
        variant_id: "dedicated-variant",
        base_form_ids: ["dedicated-form"],
        allowed_meaning_ids: ["meaning-give-2", "meaning-give-3"]
      },
      {
        ...general,
        form_id: "empty-form",
        variant_id: "empty-variant",
        spelling: "unused",
        base_form_ids: ["empty-form"],
        allowed_meaning_ids: []
      }
    );
    const headword = kind === "word" ? "give" : "give up";
    candidate.kind = kind;
    candidate.headword = headword;
    for (const form of candidate.forms) {
      if (form.spelling === "give") form.spelling = headword;
    }
    search.mockResolvedValue({ ...giveEntryResponse(), matches: [candidate] });
    const onSelect = vi.fn();
    render(
      <V3TextAssociationPicker
        kind={kind}
        segments={kind === "word" ? [segments[0]!] : segments}
        onSelect={onSelect}
      />
    );
    await waitFor(() => {
      fireEvent.click(column(0).getByText(headword, { exact: true }));
      expect(column(1).getAllByText(`原形 ${headword}`)).toHaveLength(2);
    });
    const formColumn = 1;
    fireEvent.click(column(formColumn).getAllByText(`原形 ${headword}`)[0]!);
    expect(column(formColumn + 1).getByText("给；交给")).toBeVisible();
    expect(column(formColumn + 1).getByText("专用词义 2")).toBeVisible();
    expect(column(formColumn + 1).getByText("专用词义 3")).toBeVisible();
    fireEvent.click(column(formColumn).getAllByText(`原形 ${headword}`)[1]!);
    expect(
      column(formColumn + 1).queryByText("给；交给")
    ).not.toBeInTheDocument();
    expect(column(formColumn + 1).getByText("专用词义 3")).toBeVisible();
    expect(column(formColumn).queryByText(/unused/)).not.toBeInTheDocument();
    fireEvent.click(column(formColumn + 1).getByText("专用词义 2"));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        target_form_id: "dedicated-form",
        target_meaning_id: "meaning-give-2",
        target_base_form_id: "dedicated-form"
      })
    );
  }
);

it("关联短语的命中词形没有可用词义时不能选择", async () => {
  const response = phraseResponse();
  const matches: PublishedSentenceTargetCandidateV3[] = response.matches.map(
    (candidate) => ({
      ...candidate,
      forms: candidate.forms.map((form) => ({
        ...form,
        allowed_meaning_ids: []
      }))
    })
  );
  search.mockResolvedValue({ ...response, matches });
  render(
    <V3TextAssociationPicker
      kind="phrase"
      segments={segments}
      onSelect={vi.fn()}
    />
  );
  await waitFor(() => {
    fireEvent.click(column(0).getByText("give up", { exact: true }));
    expect(column(1).getByText(/原形 give up/)).toBeVisible();
  });
  const item = column(1).getByText(/原形 give up/);
  expect(item.closest(".ui-cascader-menu-item")).toHaveClass(
    "ui-cascader-menu-item-disabled"
  );
});

it("词形读法待确认时切语言保留选择和 revision，不重新加载候选或目标", async () => {
  search.mockResolvedValue(giveEntryResponse());
  const selected: GrammarFormLinkV3 = {
    id: "raw-link",
    source_segments: [segments[0]!],
    target_word_id: "entry-give",
    target_publication_id: "pub-give",
    target_pos_id: "pos-give",
    target_form_id: "form-give",
    target_variant_id: "variant-give",
    target_dialect: "common"
  };
  const onSelect = vi.fn();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <V3GrammarFormPicker
        kind="word"
        segments={selected.source_segments}
        selected={selected}
        onSelect={onSelect}
      />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  await chooseReading();
  const requestsBefore = [
    search.mock.calls.length,
    get.mock.calls.length,
    getPublication.mock.calls.length
  ];
  for (const locale of ["en-GB", "zh-Hant", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(onSelect).not.toHaveBeenCalled();
    expect([
      search.mock.calls.length,
      get.mock.calls.length,
      getPublication.mock.calls.length
    ]).toEqual(requestsBefore);
  }
  fireEvent.click(screen.getByRole("button", { name: "确认词形关联" }));
  expect(onSelect).toHaveBeenCalledWith({
    ...selected,
    reading_reference: readingReference
  });
});
