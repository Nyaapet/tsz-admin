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
import { App } from "@tsz/ui/admin/overlays";
import { api } from "@/lib/auth";
import { MeaningsStep } from "./MeaningsStep";
import { Preview } from "./Preview";
import { previewDraft } from "./model";
import { Relations } from "./Relations";

import {
  focusPublicationIssue,
  publicationIssueLocation
} from "./publicationIssueFocus";

it("在支持对照项的后台显示可编辑入口，旧服务不展示", () => {
  function Editor({ available }: { available: boolean }) {
    const [rows, setRows] = useState<NextDraft["senses"][number]["relations"]>(
      []
    );
    return (
      <QueryClientProvider client={new QueryClient()}>
        <Relations
          rows={rows ?? []}
          entryId="source"
          senseId="sense"
          target="en-US"
          medium="zh-Hans"
          requests={api.lexiconNext}
          disabled={false}
          contrastsAvailable={available}
          onChange={(update) => setRows((current) => update(current ?? []))}
        />
      </QueryClientProvider>
    );
  }
  const page = render(<Editor available={false} />);
  expect(
    screen.queryByRole("button", { name: "添加多选对照项" })
  ).not.toBeInTheDocument();
  page.rerender(<Editor available />);
  fireEvent.click(screen.getByRole("button", { name: "添加多选对照项" }));
  expect(screen.getByLabelText("多选对照项目标词条")).toBeInTheDocument();
});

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
    senses: [
      {
        id: "sense",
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
        senseId="sense"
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
    senses: [
      {
        id: "target-sense",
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

it("对照项选择已发布词义并记录审核时的发布版本", async () => {
  const publishedDraft = structuredClone(targetEntry.draft);
  publishedDraft.senses[0]!.definitions[0]!.text = "已发布含义";
  const publication = vi.fn().mockResolvedValue({
    entry_id: "target",
    status: "published",
    current: { id: "published-version", snapshot: { draft: publishedDraft } }
  });
  const list = vi.fn().mockResolvedValue({ items: [{ id: "target" }] });
  const workspaceList = vi
    .fn()
    .mockResolvedValue({ items: [{ id: "target" }] });
  const get = vi.fn().mockResolvedValue(targetEntry);
  function Host() {
    const [rows, setRows] = useState<
      NonNullable<NextDraft["senses"][number]["relations"]>
    >([]);
    return (
      <>
        <Relations
          rows={rows}
          entryId="source"
          senseId="sense"
          target="en-US"
          medium="zh-Hans"
          requests={{
            ...api.lexiconNext,
            list,
            workspaceList,
            get,
            publication
          }}
          disabled={false}
          contrastsAvailable
          onChange={(update) => setRows((current) => update(current))}
        />
        <output aria-label="当前关系">{JSON.stringify(rows)}</output>
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Host />
      </App>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "添加多选对照项" }));
  const input = screen.getByLabelText("多选对照项目标词条");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "work" } });
  await waitFor(() => expect(publication).toHaveBeenCalledWith("target"));
  expect(workspaceList).toHaveBeenCalledWith(
    expect.objectContaining({ status: "published", headword: "work" })
  );
  fireEvent.click((await screen.findAllByText("work")).at(-1)!);
  fireEvent.mouseDown(
    screen.getByRole("combobox", { name: "多选对照项目标词义" })
  );
  await waitFor(() => expect(publication).toHaveBeenCalledTimes(3));
  await screen.findByRole("option", { name: "target-sense", hidden: true });
  fireEvent.click(screen.getAllByText("已发布含义").at(-1)!);
  await waitFor(() =>
    expect(
      JSON.parse(screen.getByLabelText("当前关系").textContent!)[0]
    ).toMatchObject({
      relation: "contrast",
      target_word_id: "target",
      target_sense_id: "target-sense",
      target_publication_id: "published-version"
    })
  );
  expect(screen.queryByText("工作")).not.toBeInTheDocument();
});

it("选择词条后目标重新发布时不能确认旧词义", async () => {
  const firstDraft = structuredClone(targetEntry.draft);
  firstDraft.senses[0]!.definitions[0]!.text = "旧发布含义";
  const laterDraft = structuredClone(targetEntry.draft);
  laterDraft.senses[0]!.definitions[0]!.text = "新发布含义";
  const state = (id: string, draft: NextDraft) => ({
    entry_id: "target",
    status: "published",
    current: { id, snapshot: { draft } }
  });
  const publication = vi
    .fn()
    .mockResolvedValueOnce(state("old", firstDraft))
    .mockResolvedValue(state("new", laterDraft));
  const list = vi.fn().mockResolvedValue({ items: [{ id: "target" }] });
  const workspaceList = vi
    .fn()
    .mockResolvedValue({ items: [{ id: "target" }] });
  function Host() {
    const [rows, setRows] = useState<
      NonNullable<NextDraft["senses"][number]["relations"]>
    >([]);
    return (
      <>
        <Relations
          rows={rows}
          entryId="source"
          senseId="sense"
          target="en-US"
          medium="zh-Hans"
          requests={{ ...api.lexiconNext, list, workspaceList, publication }}
          disabled={false}
          contrastsAvailable
          onChange={(update) => setRows((current) => update(current))}
        />
        <output aria-label="当前关系">{JSON.stringify(rows)}</output>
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
  fireEvent.click(screen.getByRole("button", { name: "添加多选对照项" }));
  const input = screen.getByLabelText("多选对照项目标词条");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "work" } });
  fireEvent.click((await screen.findAllByText("work")).at(-1)!);
  fireEvent.mouseDown(
    screen.getByRole("combobox", { name: "多选对照项目标词义" })
  );
  await waitFor(() => expect(publication).toHaveBeenCalledTimes(3));
  const old = screen.queryAllByText("旧发布含义").at(-1);
  if (old) fireEvent.click(old);
  expect(
    JSON.parse(screen.getByLabelText("当前关系").textContent!)[0]
      .target_sense_id
  ).toBeUndefined();
});

it("同一目标已有近义词关系时，对照项不提供草稿独有词义", async () => {
  const draft = structuredClone(targetEntry);
  draft.draft.senses.push({
    ...draft.draft.senses[0]!,
    id: "draft-only",
    definitions: [
      {
        id: "extra",
        locale: "zh-Hans",
        style: "definition",
        text: "草稿独有含义"
      }
    ]
  });
  const list = vi.fn().mockResolvedValue({ items: [{ id: "target" }] });
  const workspaceList = vi
    .fn()
    .mockResolvedValue({ items: [{ id: "target" }] });
  const get = vi.fn().mockResolvedValue(draft);
  const publication = vi
    .fn()
    .mockResolvedValue({
      entry_id: "target",
      status: "published",
      current: {
        id: "published-version",
        snapshot: { draft: targetEntry.draft }
      }
    });
  function Host() {
    const [rows, setRows] = useState<
      NonNullable<NextDraft["senses"][number]["relations"]>
    >([]);
    return (
      <Relations
        rows={rows}
        entryId="source"
        senseId="sense"
        target="en-US"
        medium="zh-Hans"
        requests={{ ...api.lexiconNext, list, workspaceList, get, publication }}
        disabled={false}
        contrastsAvailable
        onChange={(update) => setRows((current) => update(current))}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <App>
        <Host />
      </App>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "添加近义词" }));
  const synonym = screen.getByLabelText("近义词目标词条");
  fireEvent.focus(synonym);
  fireEvent.change(synonym, { target: { value: "work" } });
  fireEvent.click((await screen.findAllByText("work")).at(-1)!);
  fireEvent.click(screen.getByRole("button", { name: "添加多选对照项" }));
  const contrast = screen.getByLabelText("多选对照项目标词条");
  fireEvent.focus(contrast);
  fireEvent.change(contrast, { target: { value: "work" } });
  await waitFor(() => expect(publication).toHaveBeenCalledWith("target"));
  fireEvent.click((await screen.findAllByText("work")).at(-1)!);
  fireEvent.mouseDown(
    screen.getByRole("combobox", { name: "多选对照项目标词义" })
  );
  await waitFor(() => expect(publication).toHaveBeenCalledTimes(3));
  expect(screen.queryByText("草稿独有含义")).not.toBeInTheDocument();
});

it("只读及编辑转保存中时禁用目标词义和排序，保留现有关系", async () => {
  const rows = ["first", "second"].map((id) => ({
    id,
    relation: "synonym",
    target_word_id: id,
    target_sense_id: "target-sense",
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
        senseId="source-sense"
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
      target_sense_id: "target-sense",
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
        senseId="source-sense"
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
    senses: [
      {
        id: "source-sense",
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      },
      {
        id: "other-sense",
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
  const requests = { ...api.lexiconNext, list, get };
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
  expect(screen.getByText("暂无派生词")).toBeVisible();
  expect(screen.getByText("暂无近义词")).toBeVisible();
  expect(screen.getByText("暂无反义词")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "添加近义词" }));
  expect(screen.queryByText("暂无近义词")).not.toBeInTheDocument();
  expect(screen.getByText("暂无反义词")).toBeVisible();
  fireEvent.focus(screen.getByPlaceholderText("搜索关联词"));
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
  const senseSelect = screen.getByRole("combobox", { name: "近义词目标词义" });
  fireEvent.mouseDown(senseSelect);
  fireEvent.click((await screen.findAllByText("工作")).at(-1)!);
  fireEvent.change(screen.getByRole("spinbutton", { name: "相似度" }), {
    target: { value: "87.5" }
  });
  await waitFor(() =>
    expect(
      JSON.parse(screen.getByLabelText("当前草稿").textContent!).senses[0]
        .relations[0]
    ).toMatchObject({
      relation: "synonym",
      target_word_id: "target",
      target_sense_id: "target-sense",
      score: "87.5"
    })
  );
  fireEvent.click(screen.getByRole("button", { name: "回读预览" }));
  expect(saved!.senses[1]).toEqual(initial.senses[1]);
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
      senses: [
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
              target_sense_id: "target-sense",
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
              sense_id: "target-sense",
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
