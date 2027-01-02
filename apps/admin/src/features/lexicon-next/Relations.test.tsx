import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { expect, it, onTestFinished, vi } from "vitest";
import type { NextDraft, NextEntry } from "@tsz/types";
import { App } from "@nyaapet/ui/admin/overlays";
import { api } from "@/lib/auth";
import { MeaningsStep } from "./MeaningsStep";
import { Preview } from "./Preview";
import { previewDraft } from "./model";
import { Relations } from "./Relations";

import {
  focusPublicationIssue,
  publicationIssueLocation
} from "./publicationIssueFocus";

it("发布提醒展开已折叠的派生词分组并定位到对应词义", async () => {
  const scroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    HTMLElement.prototype.scrollIntoView = scroll;
  });
  const rows = [
    {
      id: "first",
      relation: "derivative",
      pending_target_headword: "worker",
      pending_target_gloss: "工人",
      score: "80"
    },
    {
      id: "second",
      relation: "derivative",
      pending_target_headword: "worker",
      pending_target_gloss: "工作者",
      score: "80"
    }
  ];
  const draft: NextDraft = {
    schema_version: 1,
    headword: "work",
    forms: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: [],
        relations: rows
      }
    ]
  };
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Relations
        rows={rows}
        entryId="source"
        meaningId="meaning"
        target="en-GB"
        medium="zh-Hans"
        requests={api.lexiconNext}
        disabled={false}
        onChange={onChange}
      />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "收起派生词" }));
  fireEvent.click(screen.getByRole("button", { name: "收起拓展词" }));
  const location = publicationIssueLocation(
    draft,
    {
      node_id: "second",
      field: "relations",
      message: "拓展词尚未关联，将仅显示已填写的文本"
    },
    "en-GB"
  );
  const controller = new AbortController();
  onTestFinished(() => controller.abort());
  focusPublicationIssue(location, controller.signal, () => undefined);
  await waitFor(() =>
    expect(
      screen.getByRole("textbox", { name: "派生词待关联词义 2" })
    ).toHaveFocus()
  );
  expect(onChange).not.toHaveBeenCalled();
});

const targetEntry: NextEntry = {
  id: "target",
  target_language: "en",
  medium_locale: "zh-Hans",
  kind: "word",
  owner_id: "owner",
  revision: 1,
  updated_at: "2026-11-15T00:00:00Z",
  draft: {
    schema_version: 1,
    headword: "work",
    forms: [],
    meanings: [
      {
        id: "target-meaning",
        part_of_speech: "noun",
        equivalents: [],
        definitions: [
          {
            id: "target-definition",
            locale: "zh-Hans",
            text: "工作",
            style: "definition"
          }
        ]
      }
    ]
  }
};

it("只读及编辑转保存中时禁用目标词义和排序，保留现有关系", async () => {
  const rows = ["first", "second"].map((id) => ({
    id,
    relation: "synonym",
    target_word_id: id,
    target_meaning_id: "target-meaning",
    score: "80"
  }));
  const before = structuredClone(rows);
  const get = vi
    .fn()
    .mockImplementation(async (id: string) => ({ ...targetEntry, id }));
  const onChange = vi.fn();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (disabled: boolean) => (
    <QueryClientProvider client={client}>
      <Relations
        rows={rows}
        entryId="source"
        meaningId="source-meaning"
        target="en-GB"
        medium="zh-Hans"
        requests={{ ...api.lexiconNext, get }}
        disabled={disabled}
        onChange={onChange}
      />
    </QueryClientProvider>
  );
  const view = render(content(true));
  await waitFor(() =>
    expect(screen.getAllByLabelText("近义词目标词条")[0]).toHaveValue("work")
  );
  const handles = () => screen.getAllByRole("button", { name: /^拖动近义词/ });
  const assertDisabled = () => {
    for (const control of [
      ...screen.getAllByLabelText("近义词目标词义"),
      ...handles()
    ])
      expect(control).toBeDisabled();
    for (const handle of handles())
      expect(handle).toHaveAttribute("draggable", "false");
    fireEvent.keyDown(handles()[0]!, { key: "ArrowDown" });
    expect(onChange).not.toHaveBeenCalled();
  };
  assertDisabled();
  view.rerender(content(false));
  expect(screen.getAllByLabelText("近义词目标词义")[0]).toBeEnabled();
  fireEvent.keyDown(handles()[0]!, { key: "ArrowDown" });
  expect(onChange).toHaveBeenCalledTimes(1);
  onChange.mockClear();
  view.rerender(content(true));
  assertDisabled();
  expect(rows).toEqual(before);
});

it("已关联目标读取失败显示重试，恢复后回显且不改写草稿", async () => {
  const rows = [
    {
      id: "relation",
      relation: "synonym",
      target_word_id: "target",
      target_meaning_id: "target-meaning",
      score: "87.5"
    }
  ];
  const get = vi
    .fn()
    .mockRejectedValueOnce(new Error("暂时不可用"))
    .mockResolvedValue(targetEntry);
  const onChange = vi.fn();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Relations
        rows={rows}
        entryId="source"
        meaningId="source-meaning"
        target="en-GB"
        medium="zh-Hans"
        requests={{ ...api.lexiconNext, get }}
        disabled={false}
        onChange={onChange}
      />
    </QueryClientProvider>
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("关联词读取失败");
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await waitFor(() =>
    expect(screen.getByLabelText("近义词目标词条")).toHaveValue("work")
  );
  expect(screen.queryByRole("alert")).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
  expect(onChange).not.toHaveBeenCalled();
});

it("新版接入 V1 拓展词，候选按语言隔离，关联保存回读与预览保留其他词义", async () => {
  const initial: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    meanings: [
      {
        id: "source-meaning",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      },
      {
        id: "other-meaning",
        part_of_speech: "verb",
        definitions: [],
        equivalents: []
      }
    ]
  };
  const list = vi.fn().mockResolvedValue({
    items: [{ id: "source" }, { id: "target" }],
    pagination: { page: 1, page_size: 4, total: 2, total_pages: 1 }
  });
  const get = vi.fn().mockResolvedValue(targetEntry);
  const requests = {
    ...api.lexiconNext,
    list,
    get,
    equivalentCatalog: vi.fn().mockResolvedValue({
      registers: [],
      domains: [],
      tags: [{ id: "special", name_zh: "考试重点", name_en: "Exam" }]
    })
  };
  let saved: NextDraft | undefined;
  function Host() {
    const [draft, setDraft] = useState(initial);
    const [readBack, setReadBack] = useState(false);
    return (
      <>
        {readBack ? (
          <Preview
            requests={requests}
            view={previewDraft(draft, "en-GB", "zh-Hans")}
          />
        ) : (
          <MeaningsStep
            entryId="source"
            relationsAvailable
            requests={requests}
            value={draft}
            kind="word"
            formEditorAvailable={false}
            target="en-GB"
            medium="zh-Hans"
            partOfSpeechCodes={["noun", "verb"]}
            disabled={false}
            onChange={setDraft}
          />
        )}
        <button
          onClick={() => {
            saved = structuredClone(draft);
            setDraft(JSON.parse(JSON.stringify(draft)));
            setReadBack(true);
          }}
        >
          回读预览
        </button>
        <output aria-label="当前草稿">{JSON.stringify(draft)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <App>
        <Host />
      </App>
    </QueryClientProvider>
  );
  expect(screen.getByRole("button", { name: "收起拓展词" })).toBeVisible();
  for (const type of ["派生词", "近义词", "反义词"]) {
    expect(screen.getByRole("button", { name: "添加" + type })).toBeEnabled();
    expect(screen.queryByText("暂无" + type)).toBeNull();
  }
  fireEvent.click(screen.getByRole("button", { name: "添加近义词" }));
  expect(screen.queryByText("暂无近义词")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "添加反义词" })).toBeEnabled();
  expect(screen.getByPlaceholderText("搜索关联词")).toHaveFocus();
  fireEvent.change(screen.getByPlaceholderText("搜索关联词"), {
    target: { value: "work" }
  });
  const option = (await screen.findAllByText("work")).at(-1)!;
  expect(list).toHaveBeenCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "work",
    page_size: 4
  });
  expect(get).toHaveBeenCalledWith("target");
  expect(get).not.toHaveBeenCalledWith("source");
  fireEvent.click(option);
  const meaningSelect = screen.getByRole("combobox", {
    name: "近义词目标词义"
  });
  fireEvent.mouseDown(meaningSelect);
  fireEvent.click((await screen.findAllByText("工作")).at(-1)!);
  fireEvent.change(screen.getByRole("spinbutton", { name: "相似度" }), {
    target: { value: "87.5" }
  });
  await waitFor(() =>
    expect(
      JSON.parse(screen.getByLabelText("当前草稿").textContent!).meanings[0]
        .relations[0]
    ).toMatchObject({
      relation: "synonym",
      target_word_id: "target",
      target_meaning_id: "target-meaning",
      score: "87.5"
    })
  );
  expect(
    (await screen.findByRole("combobox", { name: /近义词 work 标签/ })).closest(
      ".word-relation-row"
    )
  ).toContainElement(screen.getByLabelText("拖动近义词 1"));
  fireEvent.click(screen.getByRole("button", { name: "更多属性" }));
  for (const name of [/词义.*标签/, /近义词 work 标签/]) {
    fireEvent.mouseDown(await screen.findByRole("combobox", { name }));
    fireEvent.click((await screen.findAllByText("考试重点")).at(-1)!);
  }
  fireEvent.click(screen.getByRole("button", { name: "回读预览" }));
  expect(saved!.meanings[0]!.tag_ids).toEqual(["special"]);
  expect(saved!.meanings[0]!.relation_tags).toEqual([
    { relation_id: saved!.meanings[0]!.relations![0]!.id, tag_ids: ["special"] }
  ]);
  expect(saved!.meanings[1]).toEqual(initial.meanings[1]);
  const section = within(screen.getByRole("region", { name: "拓展词" }));
  expect(await section.findByText("work")).toBeVisible();
  expect(section.getByText(/工作.*87.5%/)).toBeVisible();
});

it.each([
  ["en-GB", "work"],
  ["en-US", "works"]
])(
  "发布预览 %s 显示冻结拼写 %s，不请求后来变化的目标草稿",
  (target, spelling) => {
    const get = vi
      .fn()
      .mockRejectedValue(new Error("should not read live draft"));
    const data: NextDraft = {
      schema_version: 1,
      headword: "job",
      forms: [],
      meanings: [
        {
          id: "source",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [],
          relations: [
            {
              id: "relation",
              relation: "synonym",
              target_word_id: "target",
              target_meaning_id: "target-meaning",
              score: "80"
            }
          ]
        }
      ]
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Preview
          view={previewDraft(data, target!, "zh-Hans")}
          requests={{ ...api.lexiconNext, get }}
          relationTargets={[
            {
              entry_id: "target",
              meaning_id: "target-meaning",
              publication_id: "frozen",
              headword: "old spelling",
              forms: [
                { id: "uk", locale: "en-GB", text: "work" },
                { id: "us", locale: "en-US", text: "works" }
              ],
              gloss: "发布时的含义"
            }
          ]}
        />
      </QueryClientProvider>
    );
    expect(screen.getByText(spelling!)).toBeVisible();
    expect(screen.getByText(/发布时的含义/)).toBeVisible();
    expect(get).not.toHaveBeenCalled();
  }
);

it("拖动整条近义词可以放在另一条的匹配词义输入框上", () => {
  const rows = ["middle", "heart"].map((word) => ({
    id: word,
    relation: "synonym" as const,
    pending_target_headword: word,
    pending_target_gloss: word,
    score: "80"
  }));
  function Host() {
    const [items, setItems] =
      useState<NonNullable<NextDraft["meanings"][number]["relations"]>>(rows);
    return (
      <Relations
        rows={items}
        entryId="source"
        meaningId="s"
        target="en-GB"
        medium="zh-Hans"
        requests={api.lexiconNext}
        disabled={false}
        onChange={setItems}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Host />
    </QueryClientProvider>
  );
  const data = new Map<string, string>();
  const dataTransfer = {
    get types() {
      return [...data.keys()];
    },
    setData: (k: string, v: string) => data.set(k, v),
    getData: (k: string) => data.get(k)
  };
  const to = screen.getAllByLabelText("近义词待关联词义")[1]!;
  fireEvent.dragStart(screen.getByLabelText("拖动近义词 1"), { dataTransfer });
  fireEvent.dragOver(to, { dataTransfer });
  fireEvent.drop(to, { dataTransfer });
  expect(screen.getAllByLabelText("近义词待关联词义")[0]).toHaveValue("heart");
});

it("同一派生词的标签框分别跟随各自的匹配词义", () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Relations
        rows={["集体主义", "群体意识"].map((gloss, index) => ({
          id: String(index),
          relation: "derivative",
          pending_target_headword: "weism",
          pending_target_gloss: gloss,
          score: "85"
        }))}
        entryId="source"
        meaningId="s"
        target="en-GB"
        medium="zh-Hans"
        requests={api.lexiconNext}
        disabled={false}
        tags={[]}
        onTagsChange={vi.fn()}
        onChange={vi.fn()}
      />
    </QueryClientProvider>
  );
  for (const n of [1, 2]) {
    const gloss = screen.getByLabelText(`派生词待关联词义 ${n}`);
    expect(gloss.closest(".word-relation-gloss-row")).toContainElement(
      screen.getByRole("combobox", { name: `派生词 weism 标签 ${n}` })
    );
  }
});
