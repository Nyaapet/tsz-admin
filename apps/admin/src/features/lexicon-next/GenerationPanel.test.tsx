import { webcrypto } from "node:crypto";
import { useState, type ComponentProps } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import { lexiconStudio } from "@/lib/auth";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { deferred } from "@/features/dictionary/word-creation/wordCreation.test.helper";
import type {
  AssistantCandidatePos,
  NextAgentInput,
  NextAgentResult,
  NextDraft
} from "@tsz/types";
import {
  EntryAssistantButton,
  SectionAI,
  GenerationSenseScope
} from "./GenerationActions";
import { GenerationPanel } from "./GenerationPanel";
import { GenerationResult } from "./GenerationResult";
import { fillGeneratedDraft } from "./generatedDraft";

function result(input: NextAgentInput): NextAgentResult {
  return {
    run_id: input.run_id,
    snapshot_id: input.snapshot_id,
    base_revision: input.base_revision,
    done: true,
    requires_human_review: true,
    steps: [{ section: "definitions", state: "completed", error: "" }],
    sources: [],
    proposals: {
      dialect: [],
      forms: [],
      senses: [],
      groups: [],
      grammar: [],
      definitions: [{ sense: 0, english: "Next day", explanation: "第二天" }],
      examples: [],
      translations: [],
      equivalents: [],
      relations: []
    }
  };
}
const draft: NextDraft = {
  schema_version: 1,
  headword: "tomorrow",
  forms: [],
  senses: []
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([true, false])(
  "拓展词预览和一键配置共用编辑表单规则（缓存：%s）",
  async (useCache) => {
    vi.stubGlobal("crypto", webcrypto);
    const manual = {
      id: "manual",
      relation: "synonym",
      pending_target_headword: "conversation",
      pending_target_gloss: "谈话",
      score: "92"
    };
    const chat: NextDraft = {
      ...draft,
      headword: "chat",
      senses: [
        {
          id: "chat-noun",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [{ id: "gloss", locale: "zh-Hans", text: "闲谈" }],
          relations: [manual]
        }
      ]
    };
    const ready = deferred<void>();
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      await ready.promise;
      const view = result(input);
      view.steps = [{ section: "relations", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.proposals.relations = [
        {
          sense: 0,
          kind: "synonym",
          word: "闲聊",
          gloss: "非正式交谈",
          score: 90
        },
        {
          sense: 0,
          kind: "derivative",
          word: "chats",
          gloss: "复数形式",
          score: 70
        },
        {
          sense: 0,
          kind: "synonym",
          word: "small talk",
          gloss: "寒暄",
          score: 85.25
        },
        {
          sense: 0,
          kind: "synonym",
          word: " SMALL  TALK ",
          gloss: "闲聊",
          score: 80
        },
        {
          sense: 0,
          kind: "derivative",
          word: "chatty",
          gloss: "健谈的",
          score: 80,
          target: { entry_id: "chatty-entry", sense_id: "chatty-sense" }
        },
        {
          sense: 0,
          kind: "synonym",
          word: "chitchat",
          gloss: "闲聊",
          score: 83,
          target: { entry_id: "chitchat-entry", sense_id: "chitchat-sense" }
        },
        {
          sense: 0,
          kind: "synonym",
          word: "Conversation",
          gloss: "交谈",
          score: 87
        },
        {
          sense: 0,
          kind: "derivative",
          word: "chatter",
          gloss: "闲聊",
          score: 74
        },
        {
          sense: 0,
          kind: "antonym",
          word: "silence",
          gloss: "沉默",
          score: 100.01
        }
      ];
      return view;
    });
    const lookup = async (id: string, input: NextAgentInput) => ({
      candidate: {
        source_run_id: "cached",
        generated_at: "2026-11-25T01:00:00Z",
        result: await generate(id, input)
      }
    });
    const onFill = vi.fn((view: NextAgentResult) =>
      fillGeneratedDraft(
        chat,
        view,
        partOfSpeechCatalogFixture,
        "en-GB",
        "zh-Hans",
        "editor"
      )
    );
    render(
      <GenerationPanel
        entryId="chat"
        revision={1}
        draft={chat}
        medium="zh-Hans"
        target="en-GB"
        sections={["relations"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        lookup={useCache ? lookup : undefined}
        sectionCandidatesAvailable={useCache}
        onFill={(view) => !!onFill(view)}
      >
        <GenerationSenseScope id="chat-noun" label="词义 1">
          <SectionAI section="relations" />
        </GenerationSenseScope>
      </GenerationPanel>
    );
    fireEvent.click(screen.getByRole("button", { name: "AI 生成拓展词" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("chat")).toBeVisible();
    expect(dialog.getByText("词义 1")).toBeVisible();
    expect(dialog.getByText("闲谈")).toBeVisible();
    if (useCache) {
      expect(await dialog.findByText("正在查询上次候选…")).toBeVisible();
    } else {
      const start = dialog.getByRole("button", { name: "开始生成" });
      expect(
        dialog.queryByRole("button", { name: "AI 生成拓展词" })
      ).toBeNull();
      fireEvent.click(start);
      expect(start).toBeDisabled();
      expect(dialog.getByText("正在生成拓展词…")).toBeVisible();
      expect(dialog.getByRole("button", { name: "停止生成" })).toBeEnabled();
    }
    expect(dialog.queryByText("没有可用候选")).toBeNull();
    await act(async () => ready.resolve());
    const synonyms = within(
      await dialog.findByRole("region", { name: "近义词" })
    );
    const derivatives = within(dialog.getByRole("region", { name: "派生词" }));
    const [internal, pending] = synonyms.getAllByRole("listitem");
    expect(internal).toHaveTextContent("chitchat");
    expect(within(internal!).getByText("已发布")).toBeVisible();
    expect(within(internal!).queryByText("待关联")).not.toBeInTheDocument();
    expect(pending).toHaveTextContent(/small talk.*相似度.*85\.25%/);
    expect(within(pending!).getByText("待关联")).toBeVisible();
    expect(within(pending!).queryByText("已发布")).not.toBeInTheDocument();
    expect(derivatives.getAllByRole("listitem")[0]).toHaveTextContent("chatty");
    expect(derivatives.getByText("chatter")).toBeVisible();
    expect(dialog.queryByText("非正式交谈")).toBeNull();
    expect(dialog.queryByText("chats", { exact: true })).toBeNull();
    expect(dialog.queryByText("silence", { exact: true })).toBeNull();
    expect(dialog.queryByRole("tab", { name: "词典参考" })).toBeNull();
    expect(onFill).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
    expect(onFill.mock.results[0]?.value.draft.senses[0]?.relations).toEqual([
      manual,
      expect.objectContaining({
        relation: "derivative",
        target_word_id: "chatty-entry",
        target_sense_id: "chatty-sense",
        score: "80"
      }),
      expect.objectContaining({
        relation: "synonym",
        target_word_id: "chitchat-entry",
        target_sense_id: "chitchat-sense",
        score: "83"
      }),
      expect.objectContaining({
        relation: "synonym",
        pending_target_headword: "small talk",
        pending_target_gloss: "寒暄",
        score: "85.25"
      }),
      expect.objectContaining({
        relation: "derivative",
        pending_target_headword: "chatter",
        pending_target_gloss: "闲聊",
        score: "74"
      })
    ]);
    expect(
      onFill.mock.results[0]?.value.draft.senses[0]?.relations?.[1]
    ).not.toHaveProperty("pending_target_headword");
  }
);

it.each(["", "用于打招呼的你好"])(
  "拓展词空态按请求词义提示，重试可显示未入库的 hi（释义：%j）",
  async (gloss) => {
    vi.stubGlobal("crypto", webcrypto);
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      const view = result(input);
      view.steps = [{ section: "relations", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.sources = [
        {
          source: "有道",
          locator: "",
          status: "found",
          excerpt: "hello · 释义 你好"
        }
      ];
      if (input.force_refresh) {
        view.proposals.relations = [
          {
            sense: 0,
            kind: "synonym",
            word: "hi",
            gloss: "你好；嗨",
            score: 96
          }
        ];
      }
      return view;
    });
    const onFill = vi.fn(() => true);
    render(
      <GenerationPanel
        entryId="hello"
        revision={1}
        draft={{
          ...draft,
          headword: "hello",
          senses: [
            {
              id: "greeting",
              part_of_speech: "interjection",
              definitions: [],
              equivalents: gloss
                ? [{ id: "gloss", locale: "zh-Hans", text: gloss }]
                : []
            }
          ]
        }}
        medium="zh-Hans"
        target="en-GB"
        sections={["relations"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        lookup={async () => ({ candidate: null })}
        sectionCandidatesAvailable
        onFill={onFill}
      >
        <GenerationSenseScope id="greeting" label="词义 1">
          <SectionAI section="relations" />
        </GenerationSenseScope>
      </GenerationPanel>
    );
    fireEvent.click(screen.getByRole("button", { name: "AI 生成拓展词" }));
    const dialog = within(screen.getByRole("dialog"));
    const setupHint = dialog.queryByText("建议先补充当前词义");
    if (gloss) expect(setupHint).not.toBeInTheDocument();
    else {
      expect(setupHint).toBeVisible();
      expect(
        dialog.getByText(
          "关闭抽屉，在当前词义下填写释义或添加常见译词，再回来生成拓展词。"
        )
      ).toBeVisible();
    }
    const start = dialog.getByRole("button", { name: "开始生成" });
    expect(start).toBeEnabled();
    fireEvent.click(start);

    const empty = await dialog.findByRole("heading", {
      name: "本次没有可用的拓展词"
    });
    expect(setupHint).not.toBeInTheDocument();
    const hint = dialog.queryByText(
      "当前词义缺少释义或译词。补充后再重新生成。"
    );
    if (gloss) expect(hint).not.toBeInTheDocument();
    else expect(hint).toBeVisible();
    expect(generate.mock.calls[0]?.[1]).toMatchObject({
      senses: [{ pos: "interjection", gloss }]
    });
    expect(
      dialog.queryByRole("heading", { name: "拓展词候选" })
    ).not.toBeInTheDocument();
    expect(
      dialog.queryByRole("button", { name: "一键配置" })
    ).not.toBeInTheDocument();
    expect(dialog.getByRole("tab", { name: "词典参考" })).toBeVisible();

    fireEvent.click(dialog.getByRole("button", { name: "重新生成" }));
    const synonyms = within(
      await dialog.findByRole("region", { name: "近义词" })
    );
    expect(synonyms.getByText("hi")).toBeVisible();
    expect(synonyms.getByText("待关联")).toBeVisible();
    expect(empty).not.toBeInTheDocument();
    expect(onFill).not.toHaveBeenCalled();
  }
);

it.each([true, false])(
  "语义区间先预览再显式回填，按服务能力读回和刷新（%s）",
  async (sectionCandidatesAvailable) => {
    vi.stubGlobal("crypto", webcrypto);
    const groupResult = (input: NextAgentInput, name: string) => {
      const view = result(input);
      view.steps = [{ section: "groups", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.proposals.groups = [
        { sense: 0, name_zh: name, name_en: "movement" },
        { sense: 1, name_zh: "经营", name_en: "management" }
      ];
      return view;
    };
    let currentRunId = "previous-run";
    const lookup = vi.fn(async (_id: string, input: NextAgentInput) => ({
      candidate: {
        source_run_id: currentRunId,
        generated_at: "2026-11-25T01:00:00Z",
        result: groupResult(
          input,
          currentRunId === "previous-run" ? "快速奔跑" : "步行或跑步"
        )
      }
    }));
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      currentRunId = input.run_id;
      return groupResult(input, "步行或跑步");
    });
    const onFill = vi.fn(() => true);
    render(
      <GenerationPanel
        entryId="entry"
        revision={1}
        draft={{
          ...draft,
          headword: "run",
          senses: ["跑步", "经营业务"].map((text, index) => ({
            id: String(index),
            part_of_speech: "verb",
            definitions: [],
            equivalents: [{ id: text, locale: "zh-Hans", text }]
          }))
        }}
        medium="zh-Hans"
        target="en-GB"
        sections={["groups"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        lookup={lookup}
        sectionCandidatesAvailable={sectionCandidatesAvailable}
        onFill={onFill}
      >
        <SectionAI section="groups" />
      </GenerationPanel>
    );
    fireEvent.click(screen.getByRole("button", { name: "AI 生成语义区间" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(generate).not.toHaveBeenCalled();
    if (sectionCandidatesAvailable) {
      expect(await dialog.findByText("快速奔跑")).toBeVisible();
      expect(generate).not.toHaveBeenCalled();
      fireEvent.click(dialog.getByRole("button", { name: "重新生成" }));
    } else {
      expect(lookup).not.toHaveBeenCalled();
      fireEvent.click(dialog.getByRole("button", { name: "AI 生成语义区间" }));
    }
    expect(await dialog.findByText("步行或跑步")).toBeVisible();
    expect(generate.mock.calls[0]?.[1].force_refresh).toBe(
      sectionCandidatesAvailable ? true : undefined
    );
    expect(
      within(dialog.getByRole("row", { name: /经营业务/ })).getByText(
        "management"
      )
    ).toBeVisible();
    expect(onFill).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
    expect(onFill).toHaveBeenCalledWith(
      expect.objectContaining({
        proposals: expect.objectContaining({ groups: expect.any(Array) })
      }),
      expect.objectContaining({ section: "groups" }),
      [],
      currentRunId
    );
  }
);

it("等待期间修改本地草稿会阻止迟到的回填", async () => {
  vi.stubGlobal("crypto", webcrypto);
  let finish: () => void = () => {};
  const generate = vi.fn(
    (_id: string, input: NextAgentInput) =>
      new Promise<NextAgentResult>((resolve) => {
        finish = () => resolve(result(input));
      })
  );
  const onFill = vi.fn(() => true);
  const props = {
    entryId: "entry",
    revision: 1,
    draft,
    medium: "zh-Hans",
    target: "en-GB",
    sections: ["definitions" as const],
    contextVersion: "1",
    examples: [],
    disabled: false,
    generate,
    onFill,
    children: <EntryAssistantButton />
  };
  const ui = render(<GenerationPanel {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  ui.rerender(
    <GenerationPanel {...props} draft={{ ...draft, headword: "tomorrows" }} />
  );
  finish();
  expect(
    await screen.findByText("草稿或编辑状态已变化，请重新生成。")
  ).toBeVisible();
  expect(onFill).not.toHaveBeenCalled();
});
it.each(["重试成功", "草稿改变", "权限收回", "生成能力关闭后恢复"])(
  "整词目录加载失败后复用生成结果：%s",
  async (scenario) => {
    vi.stubGlobal("crypto", webcrypto);
    const entry: NextDraft = {
      ...draft,
      senses: [
        {
          id: "sense",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [{ id: "existing", locale: "zh-Hans", text: "次日" }]
        }
      ]
    };
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      const view = result(input);
      view.steps = [{ section: "equivalents", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.proposals.equivalents.push({
        sense: 0,
        word: "明天",
        suggestion: { registers: [{ id: "spoken", name: "口语" }], domains: [] }
      });
      return view;
    });
    let releaseCatalog!: () => void;
    const loadEquivalentCatalog = vi
      .fn(async () => {
        await new Promise<void>((resolve) => {
          releaseCatalog = resolve;
        });
        return { registers: [], domains: [] };
      })
      .mockRejectedValueOnce(new Error("译词目录暂不可用"));
    const apply = vi.fn((view: NextAgentResult) =>
      fillGeneratedDraft(
        entry,
        view,
        partOfSpeechCatalogFixture,
        "en-GB",
        "zh-Hans",
        "editor"
      )
    );
    const onFill = (view: NextAgentResult) => !!apply(view);
    const props = {
      entryId: "entry",
      revision: 1,
      draft: entry,
      medium: "zh-Hans",
      target: "en-GB",
      sections: ["equivalents" as const],
      contextVersion: "1",
      examples: [],
      disabled: false,
      generate,
      loadEquivalentCatalog,
      onFill,
      children: <EntryAssistantButton />
    };
    const ui = render(<GenerationPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "生成整个词条" })
    );
    expect(await screen.findByText("译词目录暂不可用")).toBeVisible();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "重试回填" }));
    await waitFor(() => expect(loadEquivalentCatalog).toHaveBeenCalledTimes(2));
    if (scenario === "草稿改变")
      ui.rerender(
        <GenerationPanel {...props} draft={{ ...entry, headword: "today" }} />
      );
    if (scenario === "权限收回")
      ui.rerender(<GenerationPanel {...props} disabled />);
    if (scenario === "生成能力关闭后恢复") {
      ui.rerender(<GenerationPanel {...props} available={false} />);
      ui.rerender(<GenerationPanel {...props} />);
    }
    await act(async () => releaseCatalog());
    if (scenario === "重试成功") {
      await waitFor(() => expect(apply).toHaveBeenCalledOnce());
      expect(apply.mock.calls[0]![0].run_id).toBe(
        generate.mock.calls[0]![1].run_id
      );
      expect(
        apply.mock.results[0]!.value.draft.senses[0]!.equivalents
      ).toMatchObject([{ id: "existing", text: "次日" }, { text: "明天" }]);
    } else if (scenario === "生成能力关闭后恢复") {
      expect(apply).not.toHaveBeenCalled();
    } else {
      expect(
        await screen.findByText("草稿或编辑状态已变化，请重新生成。")
      ).toBeVisible();
      expect(apply).not.toHaveBeenCalled();
    }
    expect(generate).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("button", { name: "重试回填" })
    ).not.toBeInTheDocument();
  }
);

it("生成途中范围冲突后可开始新批次而不是继续旧批次", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  generate.mockImplementationOnce(async () => {
    throw new HttpError(
      409,
      "生成范围已变化，请重新生成",
      [],
      "revision_conflict"
    );
  });
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      target="en-GB"
      medium="zh-Hans"
      sections={["definitions"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={() => true}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  expect(await screen.findByText("生成范围已变化，请重新生成")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "继续生成" })
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
  expect(generate.mock.calls[0]![1].run_id).not.toBe(
    generate.mock.calls[1]![1].run_id
  );
});

it("失败板块的重试使用新批次，并保留该板块的范围", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const retry = deferred<void>();
  const onFill = vi.fn(() => true);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    if (input.sections.length > 1) {
      view.proposals.definitions = [];
      view.steps = [
        { section: "definitions", state: "failed", error: "invalid_output" },
        { section: "groups", state: "completed", error: "" }
      ];
    } else await retry.promise;
    return view;
  });
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["definitions", "groups"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      chat={vi.fn()}
      onFill={onFill}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "重新生成释义与解释" })
  );
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
  expect(generate.mock.calls[1]![1].sections).toEqual(["definitions"]);
  expect(generate.mock.calls[1]![1].run_id).not.toBe(
    generate.mock.calls[0]![1].run_id
  );
  expect(screen.getByRole("button", { name: "停止" })).toBeEnabled();
  await act(async () => retry.resolve());
  expect(await screen.findByText("第二天")).toBeVisible();
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(onFill).toHaveBeenCalledOnce();
});

it.each(["single", "all"])(
  "selects eligible examples before applying the batch limit (%s)",
  async (scope) => {
    vi.stubGlobal("crypto", webcrypto);
    const examples = Array.from({ length: 51 }, (_, i) => ({
      id: String(i + 1),
      text: "Example " + (i + 1)
    }));
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      const view = result(input);
      view.steps = [{ section: "translations", state: "completed", error: "" }];
      view.proposals.definitions = [];
      view.proposals.translations = [{ example: 0, text: "译文候选" }];
      return view;
    });
    const onFill = vi.fn(() => true);
    render(
      <GenerationPanel
        entryId="entry"
        revision={1}
        draft={draft}
        target="en-GB"
        medium="zh-Hans"
        sections={["translations"]}
        contextVersion="1"
        examples={examples}
        disabled={false}
        generate={generate}
        onFill={onFill}
      >
        <EntryAssistantButton />
        <SectionAI
          section="translations"
          sentenceId="51"
          label="第 51 条译文"
        />
      </GenerationPanel>
    );
    if (scope === "single") {
      fireEvent.click(
        screen.getByRole("button", { name: "AI 生成第 51 条译文" })
      );
      const dialog = within(screen.getByRole("dialog"));
      fireEvent.click(
        dialog.getByRole("button", { name: "AI 生成第 51 条译文" })
      );
      expect(await dialog.findByText("译文候选")).toBeVisible();
      expect(onFill).not.toHaveBeenCalled();
      fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
    } else {
      fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
      fireEvent.click(
        await screen.findByRole("button", { name: "生成整个词条" })
      );
    }
    await waitFor(() => expect(onFill).toHaveBeenCalledOnce());
    const selected =
      scope === "single" ? examples.slice(50) : examples.slice(0, 50);
    expect(generate.mock.calls[0]?.[1].examples).toEqual(
      selected.map((s) => s.text)
    );
    expect(onFill.mock.calls[0]).toEqual([
      expect.anything(),
      expect.anything(),
      selected.map((s) => s.id),
      generate.mock.calls[0]![1].run_id
    ]);
  }
);

it("迷你工作台对跨批次同名译词只更新所选的行，忽略其他批次建议", () => {
  const equivalents = Array.from({ length: 25 }, (_, index) => ({
    id: "e" + index,
    locale: "zh-Hans",
    text: index === 24 ? "译词0" : "译词" + index
  }));
  const original = {
    ...draft,
    senses: [{ id: "s", part_of_speech: "noun", definitions: [], equivalents }]
  };
  const response = result({
    run_id: "run",
    snapshot_id: "snapshot",
    base_revision: 1,
    target: "en-GB",
    headword: draft.headword,
    examples: [],
    senses: [],
    existing_pos: [],
    sections: ["equivalents"]
  });
  response.proposals.equivalents = ["译词0", "译词2"].map((word) => ({
    sense: 0,
    word,
    suggestion: { commonness: 80, registers: [], domains: [] }
  }));
  const next = fillGeneratedDraft(
    original,
    response,
    partOfSpeechCatalogFixture,
    "en-GB",
    "zh-Hans",
    "editor",
    [],
    {},
    [],
    {
      section: "equivalents",
      senseId: "s",
      equivalentBatch: 1
    }
  );
  const rows = next.draft.senses[0]!.equivalents;
  expect(rows.slice(0, 24)).toEqual(equivalents.slice(0, 24));
  expect(rows).toHaveLength(25);
  expect(rows[24]?.metadata?.commonness).toHaveLength(1);
});

it("同一词义的 49 条译词可分三批生成、回读和采纳", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const words = Array.from({ length: 49 }, (_, index) => `译词 ${index + 1}`);
  const outside = "批次以外的译词";
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const response = result(input);
    response.steps = [
      { section: "equivalents", state: "completed", error: "" }
    ];
    response.proposals.equivalents = [
      ...input.senses[0]!.equivalent_words!.map((word) => ({ sense: 0, word })),
      { sense: 0, word: outside }
    ];
    return response;
  });
  const lookup = vi.fn(async (_id: string, _input: NextAgentInput) => ({
    candidate: null
  }));
  const onFill = vi.fn(() => true);
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      medium="zh-Hans"
      target="en-GB"
      draft={{
        ...draft,
        senses: [
          {
            id: "sense",
            part_of_speech: "noun",
            definitions: [],
            equivalents: words.map((text, i) => ({
              id: `e${i}`,
              locale: "zh-Hans",
              text
            }))
          }
        ]
      }}
      sections={["equivalents"]}
      examples={[]}
      contextVersion="1"
      disabled={false}
      equivalentSuggestionsAvailable
      sectionCandidatesAvailable
      lookup={lookup}
      generate={generate}
      onFill={onFill}
    >
      <GenerationSenseScope id="sense" label="词义 1">
        <SectionAI section="equivalents" label="简体中文常见译词" />
      </GenerationSenseScope>
    </GenerationPanel>
  );
  fireEvent.click(
    screen.getByRole("button", { name: "AI 生成简体中文常见译词" })
  );
  const dialog = within(screen.getByRole("dialog"));
  for (const [batch, range] of [
    "第 1–24 条译词",
    "第 25–48 条译词",
    "第 49–49 条译词"
  ].entries()) {
    if (batch > 0) {
      fireEvent.mouseDown(dialog.getByRole("combobox", { name: "译词批次" }));
      fireEvent.click(
        await screen.findByText(range, {
          selector: ".ui-select-item-option-content"
        })
      );
    }
    const expected = words.slice(batch * 24, (batch + 1) * 24);
    await waitFor(() =>
      expect(lookup.mock.calls.at(-1)?.[1].senses[0]?.equivalent_words).toEqual(
        expected
      )
    );
    fireEvent.click(
      dialog.getByRole("button", { name: "AI 生成简体中文常见译词" })
    );
    expect(await dialog.findByText(expected.at(-1)!)).toBeVisible();
    expect(dialog.queryByText(outside)).not.toBeInTheDocument();
    expect(generate.mock.calls[batch]?.[1].senses[0]?.equivalent_words).toEqual(
      expected
    );
    fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
    await waitFor(() => expect(onFill).toHaveBeenCalledTimes(batch + 1));
  }
  expect(
    new Set(generate.mock.calls.map(([, input]) => input.snapshot_id)).size
  ).toBe(3);
  onFill.mockImplementationOnce(() => {
    throw new Error("配置失败，请重试");
  });
  fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
  const footer = dialog
    .getByRole("button", { name: "一键配置" })
    .closest(".ui-drawer-footer");
  expect(footer).toContainElement(await dialog.findByText("配置失败，请重试"));
});

it("板块工作台按入口固定词义与语言，忽略响应中的其他板块及跨板块重试", async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(lexiconStudio.scale, "receipt").mockRejectedValue(
    new Error("missing")
  );
  const chat = vi.fn<typeof lexiconStudio.chat>().mockResolvedValue("使用短句");
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    view.steps.push({
      section: "grammar",
      state: "failed",
      error: "invalid_output"
    });
    view.proposals.grammar = [{ pos: "noun", pattern: "unrelated" }];
    view.proposals.definitions.push({
      sense: 1,
      english: "Unrelated sense",
      explanation: "其他义项"
    });
    return view;
  });
  const original = {
    ...draft,
    senses: ["未来", "次日"].map((text, i) => ({
      id: "meaning-" + i,
      part_of_speech: "noun",
      definitions: [],
      equivalents: [{ id: "term-" + i, locale: "zh-Hans", text }]
    }))
  };
  const onFill = vi.fn<ComponentProps<typeof GenerationPanel>["onFill"]>(
    () => true
  );
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={original}
      medium="zh-Hans"
      target="en-GB"
      sections={["definitions", "grammar"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      chat={chat}
      generate={generate}
      onFill={onFill}
    >
      <GenerationSenseScope id="meaning-1" label="词义 2">
        <SectionAI
          section="definitions"
          locale="zh-Hans"
          label="简体中文解释"
        />
      </GenerationSenseScope>
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成简体中文解释" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByRole("button", { name: "AI 工作台" })).toBeNull();
  const prompt = dialog.getByRole("textbox", { name: /询问简体中文解释/ });
  fireEvent.change(prompt, { target: { value: "把所有词义和语法都改一下" } });
  fireEvent.keyDown(prompt, { key: "Enter" });
  await dialog.findByText("使用短句");
  const ref = chat.mock.calls[0]![0].references[0]!.text;
  expect(ref).toContain("次日");
  expect(ref).toContain("zh-Hans");
  expect(ref).not.toMatch(/未来|meaning-1|term-1/);
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "预览改动" }));
  await dialog.findByText("第二天");
  expect(dialog.queryByText("其他义项")).toBeNull();
  expect(dialog.queryByRole("button", { name: "重新生成语法结构" })).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "采纳并写入草稿" }));
  const [accepted, binding] = onFill.mock.calls[0]!;
  expect(accepted.proposals.grammar).toEqual([]);
  expect(accepted.proposals.definitions).toHaveLength(1);
  expect(generate.mock.calls[0]![1]).toMatchObject({
    sections: ["definitions"],
    studio_instructions: expect.stringContaining("使用短句"),
    senses: [{ pos: "noun", gloss: "次日" }]
  });
  const saved = fillGeneratedDraft(
    original,
    accepted,
    partOfSpeechCatalogFixture,
    "en-GB",
    "zh-Hans",
    "editor",
    [],
    {},
    [],
    binding
  );
  expect(saved.draft.senses[0]).toEqual(original.senses[0]);
  expect(saved.draft.senses[1]!.definitions).toMatchObject([
    { locale: "zh-Hans", text: "第二天" }
  ]);
  expect(saved.draft.grammar_structures).toBeUndefined();
});

it("板块工作台从语法入口先核对再写入，没有历史候选接口也不自动写入", async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(lexiconStudio.scale, "receipt").mockRejectedValue(
    new Error("missing")
  );
  const generate = vi.fn(async (_: string, input: NextAgentInput) => {
    const data = result(input);
    data.steps = [{ section: "grammar", state: "completed", error: "" }];
    data.proposals.grammar = [
      { pos: "noun", pattern: "a bank" },
      { pos: "verb", pattern: "bank on" }
    ];
    return data;
  });
  const onFill = vi.fn<ComponentProps<typeof GenerationPanel>["onFill"]>(
    () => true
  );
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["grammar"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      chat={vi.fn().mockResolvedValue("使用动词搭配")}
      generate={generate}
      onFill={onFill}
    >
      <SectionAI section="grammar" pos="verb" />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成语法结构" }));
  expect(generate).not.toHaveBeenCalled();
  const dialog = within(screen.getByRole("dialog"));
  const input = dialog.getByRole("textbox", { name: "询问语法结构" });
  fireEvent.change(input, { target: { value: "生成动词短语" } });
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(await dialog.findByRole("button", { name: "预览改动" }));
  await dialog.findByText("bank on");
  expect(dialog.queryByText("a bank")).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "采纳并写入草稿" }));
  expect(onFill.mock.calls[0]![0].proposals.grammar).toEqual([
    { pos: "verb", pattern: "bank on" }
  ]);
});

it("从第二个词义生成中文解释，预览该词义推荐的语法结构", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  const onFill = vi.fn(() => true);
  const senses = ["first", "second"].map((id, i) => ({
    id,
    part_of_speech: "noun",
    sub_pos: i ? "N-COUNT" : "N-UNCOUNT",
    definitions: [],
    equivalents: [{ id: "e" + i, locale: "zh-Hans", text: i ? "次日" : "未来" }]
  }));
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={{
        ...draft,
        senses,
        grammar_structures: [
          {
            id: "grammar",
            part_of_speech: "noun",
            sub_pos: "N-COUNT",
            variants: [
              {
                id: "common",
                locale: "en",
                content: {
                  version: 2,
                  text: "the following day",
                  annotations: []
                }
              }
            ]
          }
        ]
      }}
      catalog={partOfSpeechCatalogFixture}
      medium="zh-Hans"
      target="en-GB"
      sections={["definitions", "groups"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={onFill}
    >
      <GenerationSenseScope id="second" label="词义 2">
        <SectionAI
          section="definitions"
          locale="zh-Hans"
          label="简体中文解释"
        />
      </GenerationSenseScope>
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成简体中文解释" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "AI 生成简体中文解释" }));
  expect(await dialog.findByText("第二天")).toBeVisible();
  expect(dialog.getByText("建议绑定语法结构")).toBeVisible();
  expect(dialog.getByText("the following day")).toBeVisible();
  expect(dialog.queryByText("Next day")).not.toBeInTheDocument();
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
  await waitFor(() => expect(onFill).toHaveBeenCalledOnce());
  expect(generate.mock.calls[0]![1]).toMatchObject({
    sections: ["definitions"],
    senses: [{ pos: "noun", gloss: "次日" }]
  });
  expect(onFill).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      section: "definitions",
      senseId: "second",
      locale: "zh-Hans"
    }),
    [],
    generate.mock.calls[0]![1].run_id
  );
});

it.each([
  { suggestions: false, sharedUnbound: false },
  { suggestions: true, sharedUnbound: false },
  { suggestions: false, sharedUnbound: true }
])(
  "英语释义候选展示实际回填的语法推荐（推荐字段：$suggestions，共用行不绑定：$sharedUnbound）",
  async ({ suggestions, sharedUnbound }) => {
    const fillDefinition = vi.fn<
      ComponentProps<typeof GenerationPanel>["onFill"]
    >(() => true);
    vi.stubGlobal("crypto", webcrypto);
    const ready = deferred<void>();
    const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
      await ready.promise;
      const view = result(input);
      if (suggestions) {
        const row = {
          ...view.proposals.definitions[0]!,
          english_level: "A2",
          english_style: "definition"
        } as const;
        view.proposals.definitions = [row];
      }
      return {
        ...view,
        sources: [
          {
            source: "有道",
            locator: "",
            excerpt: "tomorrow · 释义 次日",
            status: "found" as const
          }
        ]
      };
    });
    function TestPanel({ gloss }: { gloss?: string }) {
      return (
        <GenerationPanel
          dialectUsageFor={() => "general"}
          entryId="entry"
          revision={1}
          draft={{
            ...draft,
            senses: [
              {
                id: "first",
                part_of_speech: "noun",
                definitions: [],
                equivalents: [{ id: "e1", locale: "zh-Hans", text: "求知欲" }]
              },
              {
                id: "second",
                part_of_speech: "noun",
                sub_pos: "N-COUNT",
                definitions: sharedUnbound
                  ? [
                      {
                        id: "shared",
                        locale: "en",
                        text: "",
                        style: "definition",
                        grammar_unbound: true
                      }
                    ]
                  : [],
                equivalents: gloss
                  ? [{ id: "e2", locale: "zh-Hans", text: gloss }]
                  : []
              }
            ],
            grammar_structures: [
              {
                id: "next-day-grammar",
                part_of_speech: "noun",
                sub_pos: "N-COUNT",
                variants: [
                  {
                    id: "next-day-common",
                    locale: "en",
                    content: {
                      version: 2,
                      text: "the following day",
                      annotations: []
                    }
                  }
                ]
              },
              {
                id: "other-day-grammar",
                part_of_speech: "noun",
                sub_pos: "N-COUNT",
                variants: [
                  {
                    id: "other-day-common",
                    locale: "en",
                    content: {
                      version: 2,
                      text: "on another day",
                      annotations: []
                    }
                  }
                ]
              }
            ]
          }}
          catalog={partOfSpeechCatalogFixture}
          medium="zh-Hans"
          target="en-US"
          sections={["definitions"]}
          contextVersion="1"
          examples={[]}
          disabled={false}
          generate={generate}
          onFill={fillDefinition}
        >
          <GenerationSenseScope id="second" label="词义 2">
            <SectionAI
              section="definitions"
              locale="en-US"
              label="美式英语释义"
            />
          </GenerationSenseScope>
        </GenerationPanel>
      );
    }
    const view = render(<TestPanel />);
    fireEvent.click(
      screen.getByRole("button", { name: "AI 生成美式英语释义" })
    );
    const dialog = within(screen.getByRole("dialog"));
    const generateButton = dialog.getByRole("button", { name: "开始生成" });
    expect(generateButton).toBeDisabled();
    expect(dialog.getByText(/先填写当前词义的释义、解释或译词/)).toBeVisible();
    expect(generate).not.toHaveBeenCalled();
    view.rerender(<TestPanel gloss="次日" />);
    expect(dialog.getByText("当前词条")).toBeVisible();
    expect(dialog.getByText("次日")).toBeVisible();
    fireEvent.click(generateButton);
    expect(generateButton).toBeDisabled();
    expect(dialog.getByText("正在生成美式英语释义…")).toBeVisible();
    await act(async () => ready.resolve());
    expect(await dialog.findByText("Next day")).toBeVisible();
    const grammar = dialog.getByText("the following day");
    expect(grammar).toBeVisible();
    expect(grammar.parentElement).toHaveTextContent("建议绑定语法结构");
    if (sharedUnbound) {
      expect(grammar.parentElement).toHaveTextContent("仅回填美式");
      expect(grammar.parentElement).not.toHaveTextContent("按英美共用回填");
    }
    const textOnly = dialog.queryByText(
      "本次只生成释义正文，释义等级和方式可在回填后设置。"
    );
    if (suggestions) {
      expect(dialog.getByText("建议等级 A2")).toBeVisible();
      expect(dialog.getByText("建议方式 分析")).toBeVisible();
      expect(textOnly).not.toBeInTheDocument();
    } else {
      expect(textOnly).toBeVisible();
      expect(dialog.queryByText(/^建议等级/)).not.toBeInTheDocument();
    }
    expect(
      dialog.queryByRole("region", { name: "词典参考" })
    ).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("tab", { name: "词典参考" }));
    expect(dialog.getByRole("region", { name: "词典参考" })).toBeVisible();
    expect(
      dialog.queryByRole("tabpanel", { name: "美式英语释义候选" })
    ).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("tab", { name: "美式英语释义候选" }));
    expect(dialog.getByText("Next day")).toBeVisible();
    expect(dialog.getByRole("button", { name: "仅回填美式" })).toBeEnabled();
    expect(generate).toHaveBeenCalledOnce();
    expect(generate.mock.calls[0]![1].senses).toEqual([
      { pos: "noun", gloss: "次日" }
    ]);
    fireEvent.click(
      dialog.getByRole("button", {
        name: suggestions ? "按英美共用回填" : "仅回填美式"
      })
    );
    await waitFor(() => expect(fillDefinition).toHaveBeenCalledOnce());
    const binding = fillDefinition.mock.calls[0]![1];
    expect(binding).toMatchObject({
      section: "definitions",
      senseId: "second",
      locale: "en-US"
    });
    expect(binding.shareDefinition ?? false).toBe(suggestions);
  }
);

it("重开同一例句时读回候选，编辑界面变化不改变候选范围", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const lookup = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    view.steps = [{ section: "translations", state: "completed", error: "" }];
    view.proposals.translations = [{ example: 0, text: "明天见。" }];
    return {
      candidate: {
        source_run_id: "colleague-run",
        generated_at: "2026-11-25T01:00:00Z",
        result: view
      }
    };
  });
  const generate = vi.fn();
  const props = {
    entryId: "entry",
    revision: 1,
    draft,
    medium: "zh-Hans",
    target: "en-GB",
    sections: ["translations" as const],
    contextVersion: "1",
    examples: [
      { id: "first", text: "See you tomorrow." },
      { id: "other", text: "See you tomorrow." }
    ],
    disabled: false,
    generate,
    lookup,
    sectionCandidatesAvailable: true,
    onFill: vi.fn()
  };
  const panel = (sentenceId: string, contextVersion: string) => (
    <GenerationPanel {...props} contextVersion={contextVersion}>
      <SectionAI section="translations" sentenceId={sentenceId} label="译文" />
    </GenerationPanel>
  );
  const open = () =>
    fireEvent.click(screen.getByRole("button", { name: "AI 生成译文" }));
  const view = render(panel("first", "1"));
  open();
  expect(await screen.findByText("明天见。")).toBeVisible();
  const first = lookup.mock.calls[0]![1].snapshot_id;
  view.unmount();

  const otherEditor = render(panel("first", "2"));
  open();
  expect(await screen.findByText("明天见。")).toBeVisible();
  expect(lookup.mock.calls[1]![1].snapshot_id).toBe(first);
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(props.onFill).toHaveBeenCalledWith(
    expect.objectContaining({ run_id: lookup.mock.calls[1]![1].run_id }),
    expect.objectContaining({ section: "translations", sentenceId: "first" }),
    ["first"],
    "colleague-run"
  );
  otherEditor.unmount();

  render(panel("other", "2"));
  open();
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(3));
  expect(lookup.mock.calls[2]![1].snapshot_id).not.toBe(first);
  expect(generate).not.toHaveBeenCalled();
});

it("词义目录一并预览和配置有来源的方言建议", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const proposals = {
    senses: [{ pos: "noun", gloss: "公寓", level: "A2" }],
    dialect: [
      {
        sense: 0,
        usage: "en-GB" as const,
        source_locator: "fixture",
        evidence: "British"
      }
    ]
  };
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    view.steps = [
      { section: "senses", state: "completed", error: "" },
      { section: "dialect", state: "completed", error: "" }
    ];
    view.proposals = { ...view.proposals, definitions: [], ...proposals };
    return view;
  });
  const onFill = vi.fn(() => true);
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={{ ...draft, headword: "flat" }}
      medium="zh-Hans"
      target="en-GB"
      sections={["senses", "dialect"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={onFill}
    >
      <SectionAI section="senses" pos="noun" />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成词义目录" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "AI 生成词义目录" }));
  const table = within(
    await dialog.findByRole("table", { name: "词义目录候选" })
  );
  expect(table.getByRole("cell", { name: /公寓.*英式专用/s })).toBeVisible();
  expect(generate.mock.calls[0]?.[1].sections).toEqual(["senses", "dialect"]);
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "一键配置" }));
  expect(onFill).toHaveBeenCalledWith(
    expect.objectContaining({ proposals: expect.objectContaining(proposals) }),
    expect.objectContaining({ section: "senses" }),
    [],
    generate.mock.calls[0]![1].run_id
  );
});

it("整词生成自动回填后仍能刷新同一词头的参考资料", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const view = result(input);
    view.steps = [{ section: "forms", state: "completed", error: "" }];
    view.proposals.definitions = [];
    view.proposals.forms = [
      {
        pos: "noun",
        forms: [
          {
            form_type: "base",
            is_regular: true,
            uk: { spelling: "tomorrow", dict_phonetic: "təˈmɒrəʊ" },
            us: { spelling: "tomorrow", dict_phonetic: "təˈmɑːroʊ" }
          }
        ]
      }
    ];
    return view;
  });
  const refreshReference = vi.fn().mockResolvedValue({
    source: "Cambridge Dictionary",
    status: "found",
    locator: "https://dictionary.cambridge.org/dictionary/english/tomorrow",
    excerpt: "tomorrow · 英 [təˈmɒrəʊ] · 词性 noun"
  });
  function Editor() {
    const [value, setDraft] = useState(draft);
    return (
      <GenerationPanel
        entryId="entry"
        revision={1}
        draft={value}
        medium="zh-Hans"
        target="en-GB"
        sections={["forms"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        refreshReference={refreshReference}
        onFill={(generated) => {
          setDraft({
            ...value,
            forms: [
              {
                id: "form",
                locale: "en-GB",
                text: generated.proposals.forms[0]!.forms[0]!.uk.spelling
              }
            ]
          });
          return true;
        }}
      >
        <EntryAssistantButton />
        <output>{value.forms.length ? "已回填词形" : ""}</output>
      </GenerationPanel>
    );
  }
  render(<Editor />);
  fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
  fireEvent.click(await screen.findByRole("button", { name: "生成整个词条" }));
  expect(await screen.findByText("已回填词形")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
  const references = within(screen.getByRole("region", { name: "词典参考" }));
  fireEvent.click(references.getByRole("button", { name: "剑桥" }));
  fireEvent.click(references.getByRole("button", { name: "刷新剑桥资料" }));
  expect(await references.findByText("[təˈmɒrəʊ]")).toBeVisible();
  expect(refreshReference).toHaveBeenCalledWith(
    "entry",
    { base_revision: 1, headword: "tomorrow", source: "Cambridge Dictionary" },
    expect.any(AbortSignal)
  );
  expect(generate).toHaveBeenCalledOnce();
});

it("用独立标签查看同一批生成候选和词典参考", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const onFill = vi.fn(() => false);
  const refreshReference = vi
    .fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({
      source: "Merriam-Webster",
      locator: "https://www.merriam-webster.com/dictionary/center",
      excerpt: "center · 读音标记 ˈsen-tər · 词性 noun",
      status: "found"
    });
  const generate = vi.fn(
    async (_id: string, input: NextAgentInput): Promise<NextAgentResult> => {
      const view = result(input);
      return {
        ...view,
        steps: [{ section: "forms", state: "completed", error: "" }],
        sources: [
          {
            source: "内置词典",
            locator: "",
            excerpt: JSON.stringify({
              surface: "center",
              kind: "word",
              matches: [
                {
                  id: "1:verb",
                  term: "center",
                  part_of_speech: "verb",
                  glosses: ["To place at the center"],
                  forms: [{ text: "centering", tags: ["participle"] }],
                  phonetics: [{ ipa: "/ˈsɛntɚ/", tags: ["US"] }],
                  source_name: "Kaikki",
                  source_version: "fixture"
                }
              ]
            }),
            status: "found"
          },
          {
            source: "有道",
            locator: "https://dict.youdao.com/w/eng/center/",
            excerpt:
              "center · 英 [ˈsentə(r)] / 美 [ˈsentər] · 词性 n.、v. · [ 复数 centers ] · 例句证据 （柯林斯）They met in the center.",
            status: "found"
          },
          {
            source: "Oxford Learner’s Dictionaries",
            locator:
              "https://www.oxfordlearnersdictionaries.com/definition/english/center_1",
            excerpt:
              "Definition of center noun in Oxford Advanced Learner's Dictionary. Meaning, pronunciation, picture, example sentences, grammar, usage notes, synonyms and more.",
            status: "found"
          },
          {
            source: "Merriam-Webster",
            locator: "https://www.merriam-webster.com/dictionary/center",
            excerpt: "",
            status: "unavailable"
          },
          {
            source: "Cambridge Dictionary",
            locator:
              "https://dictionary.cambridge.org/dictionary/english/center",
            excerpt:
              "center · 英 [ˈsen.tə(r)] · 词性 noun、verb · [ 英式拼写 centre、美式拼写 center ]",
            status: "found"
          }
        ],
        proposals: {
          ...view.proposals,
          definitions: [],
          forms: [
            {
              pos: "noun",
              forms: [
                {
                  form_type: "base",
                  is_regular: true,
                  uk: { spelling: "centre", dict_phonetic: "/ˈsentə/" },
                  us: { spelling: "center", dict_phonetic: "/ˈsentər/" }
                }
              ]
            }
          ]
        }
      };
    }
  );
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={{
        ...draft,
        headword: "center",
        senses: Array.from({ length: 81 }, (_, index) => ({
          id: `sense-${index}`,
          part_of_speech: "noun",
          equivalents: [
            { id: `word-${index}`, locale: "zh-Hans", text: `词义 ${index}` }
          ],
          definitions: []
        }))
      }}
      medium="zh-Hans"
      target="en-GB"
      sections={["forms"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      refreshReference={refreshReference}
      onFill={onFill}
    >
      <SectionAI section="forms" />
    </GenerationPanel>
  );

  fireEvent.click(screen.getByRole("button", { name: "AI 生成词形与发音" }));
  fireEvent.click(await screen.findByRole("tab", { name: "词典参考" }));
  const references = within(
    await screen.findByRole("region", { name: "词典参考" })
  );
  expect(references.getByRole("heading", { name: "center" })).toBeVisible();
  expect(references.getByText("名词 · 动词")).toBeVisible();
  expect(references.getByText("[ˈsentə(r)]")).toBeVisible();
  expect(references.getByText("centers")).toBeVisible();
  const youdao = within(references.getByRole("group", { name: "有道" }));
  expect(youdao.getByText("发音")).toBeVisible();
  expect(youdao.getByText("（柯林斯）They met in the center.")).toBeVisible();
  expect(
    within(youdao.getByRole("group", { name: "名词" })).getByText("复数")
  ).toBeVisible();
  const switcher = within(references.getByRole("group", { name: "词典参考" }));
  expect(switcher.getAllByRole("button")).toHaveLength(5);
  fireEvent.click(switcher.getByRole("button", { name: "内置词典" }));
  const builtIn = within(references.getByRole("group", { name: "内置词典" }));
  expect(builtIn.getByText("动词")).toBeVisible();
  expect(builtIn.getByText("centering")).toBeVisible();
  expect(builtIn.getByText("/ˈsɛntɚ/")).toBeVisible();
  expect(builtIn.getByText("To place at the center")).toBeVisible();
  expect(
    references.queryByRole("button", { name: "刷新内置词典资料" })
  ).toBeNull();
  fireEvent.click(switcher.getByRole("button", { name: "有道" }));
  fireEvent.click(references.getByRole("button", { name: "下一个词典" }));
  expect(references.getByText("名词")).toBeVisible();
  expect(
    references.getByText("本次只取得词条索引，可打开原词条查看释义。")
  ).toBeVisible();
  fireEvent.click(switcher.getByRole("button", { name: "韦氏" }));
  expect(
    switcher.getByRole("button", { name: "韦氏", pressed: true })
  ).toBeVisible();
  expect(references.getByText("未能取得资料")).toBeVisible();
  expect(references.getAllByText("未返回资料")).toHaveLength(3);
  expect(references.getByRole("link", { name: "打开原词条" })).toHaveAttribute(
    "href",
    "https://www.merriam-webster.com/dictionary/center"
  );
  fireEvent.click(switcher.getByRole("button", { name: "剑桥" }));
  const cambridge = within(references.getByRole("group", { name: "剑桥" }));
  expect(cambridge.getByText("发音")).toBeVisible();
  expect(cambridge.getByText("词形")).toBeVisible();
  const spellings = within(cambridge.getByRole("group", { name: "拼写变体" }));
  expect(spellings.getByText("centre")).toBeVisible();
  expect(spellings.getByText("美式拼写")).toBeVisible();

  expect(
    screen.queryByRole("table", { name: "生成词形" })
  ).not.toBeInTheDocument();
  fireEvent.click(switcher.getByRole("button", { name: "韦氏" }));
  const refresh = references.getByRole("button", { name: "刷新韦氏资料" });
  fireEvent.click(refresh);
  expect(await references.findByRole("alert")).toHaveTextContent(
    "词典刷新失败"
  );
  expect(references.getByText("未能取得资料")).toBeVisible();
  fireEvent.click(refresh);
  expect(await references.findByText("ˈsen-tər")).toBeVisible();
  expect(references.queryByRole("alert")).toBeNull();
  expect(refreshReference).toHaveBeenCalledTimes(2);
  expect(refreshReference).toHaveBeenLastCalledWith(
    "entry",
    { base_revision: 1, headword: "center", source: "Merriam-Webster" },
    expect.any(AbortSignal)
  );
  fireEvent.click(screen.getByRole("tab", { name: "生成词形" }));
  const candidates = within(screen.getByRole("table", { name: "生成词形" }));
  expect(candidates.getByText("centre")).toBeVisible();
  expect(candidates.getByText("center")).toBeVisible();
  expect(candidates.getByText("美式").nextElementSibling).toHaveTextContent(
    "ˈsɛntər"
  );
  fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
  expect(references.getByText("ˈsen-tər")).toBeVisible();
  expect(onFill).toHaveBeenCalledOnce();
  expect(generate).toHaveBeenCalledOnce();
  expect(generate.mock.calls[0]?.[1].senses).toEqual([]);
});

it("词形抽屉区分生成和刷新状态，刷新失败后仍可采用上次候选", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const first = deferred<void>();
  const emptyRefresh = deferred<void>();
  const failedRefresh = deferred<void>();
  let attempts = 0;
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    const attempt = attempts++;
    await [first, emptyRefresh, failedRefresh][attempt]!.promise;
    const response = result(input);
    response.steps = [{ section: "forms", state: "completed", error: "" }];
    response.proposals.definitions = [];
    if (attempt === 1) return response;
    response.proposals.forms = [
      {
        pos: "noun",
        forms: [
          {
            form_type: "base",
            is_regular: true,
            uk: { spelling: "tomorrow", dict_phonetic: "/təˈmɒrəʊ/" },
            us: { spelling: "tomorrow", dict_phonetic: "/təˈmɑːroʊ/" }
          }
        ]
      }
    ];
    return response;
  });
  const onFill = vi.fn(() => true);
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["forms"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      lookup={async () => ({ candidate: null })}
      onFill={onFill}
    >
      <SectionAI section="forms" />
    </GenerationPanel>
  );

  fireEvent.click(screen.getByRole("button", { name: "AI 生成词形与发音" }));
  const dialog = within(await screen.findByRole("dialog"));
  const start = dialog.getByRole("button", { name: "开始生成" });
  expect(dialog.queryByRole("table")).not.toBeInTheDocument();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(start);
  expect(start).toBeDisabled();
  expect(dialog.getByText("正在生成词形与发音…")).toBeVisible();
  expect(dialog.queryByText("没有词形候选")).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "停止生成" })).toBeEnabled();
  await act(async () => first.resolve());

  const table = await dialog.findByRole("table", { name: "生成词形" });
  expect(
    dialog.getByRole("tab", { name: "名词", selected: true })
  ).toBeVisible();
  expect(
    dialog.getByRole("heading", { name: "第 1 组 词形变化" })
  ).toBeVisible();
  expect(
    within(table).getByRole("columnheader", { name: "词形名称" })
  ).toBeVisible();
  expect(
    within(table).getByRole("columnheader", { name: "实际发音" })
  ).toBeVisible();
  expect(within(table).getAllByText("逐字正音")).toHaveLength(2);
  expect(within(table).queryByRole("button")).not.toBeInTheDocument();
  expect(within(table).queryByRole("switch")).not.toBeInTheDocument();
  expect(
    dialog.queryByRole("region", { name: "词典参考" })
  ).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("tab", { name: "词典参考" }));
  expect(await dialog.findByRole("region", { name: "词典参考" })).toBeVisible();
  expect(
    dialog.queryByRole("table", { name: "生成词形" })
  ).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("tab", { name: "生成词形" }));
  expect(table).toBeVisible();
  const apply = dialog.getByRole("button", { name: "一键配置" });
  expect(apply).toBeEnabled();
  expect(onFill).not.toHaveBeenCalled();

  fireEvent.click(dialog.getByRole("button", { name: "重新生成" }));
  expect(dialog.getByText("正在重新生成词形与发音…")).toBeVisible();
  expect(table).toBeVisible();
  expect(apply).toBeDisabled();
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(2));
  await act(async () => emptyRefresh.resolve());
  expect(
    await dialog.findByText("本次没有新候选，仍显示上次结果。")
  ).toBeVisible();
  expect(table).toBeVisible();
  expect(apply).toBeEnabled();

  fireEvent.click(dialog.getByRole("button", { name: "重新生成" }));
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(3));
  await act(async () => failedRefresh.reject(new Error("生成服务暂不可用")));
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "生成服务暂不可用"
  );
  expect(dialog.getByRole("button", { name: "重试生成" })).toBeEnabled();
  expect(table).toBeVisible();
  fireEvent.click(apply);
  expect(await dialog.findByText("已回填到草稿，请核对后保存。")).toBeVisible();
  expect(onFill).toHaveBeenCalledOnce();
});

it.each([
  {
    format: "旧摘录",
    english: "They wrote — “欢迎” — and smiled.",
    chinese: "AI 记录到他们写了“欢迎” — 然后笑了。",
    examples:
      "例句 They wrote — “欢迎” — and smiled. — AI 记录到他们写了“欢迎” — 然后笑了。"
  },
  {
    format: "新版摘录",
    english: "They wrote — “欢迎” — and smiled.",
    chinese: "AI 记录到他们写了“欢迎”。",
    examples:
      "例句原文 They wrote — “欢迎” — and smiled. · 例句译文 AI 记录到他们写了“欢迎”。"
  }
])(
  "有道刷新后分别标记$format里的例句语言",
  async ({ english, chinese, examples }) => {
    const locator = "https://dict.youdao.com/w/eng/warm%20welcome/";
    const refreshReference = vi.fn().mockResolvedValue({
      source: "有道",
      locator,
      status: "found",
      excerpt: `warm welcome · 释义 热烈欢迎 · ${examples} · 例句原文 They waved.`
    });
    render(
      <GenerationResult
        section="forms"
        headword="warm welcome"
        sources={[
          { source: "有道", locator, status: "unavailable", excerpt: "" }
        ]}
        forms={[]}
        refreshReference={refreshReference}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
    const youdao = within(screen.getByRole("group", { name: "有道" }));
    expect(youdao.getByText("未能取得资料")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "刷新有道资料" }));
    expect(await youdao.findByText("热烈欢迎")).toBeVisible();
    const original = youdao.getByText(english);
    const translation = youdao.getByText(chinese);
    expect(original).toBeVisible();
    expect(original).toHaveAttribute("lang", "en");
    expect(translation).toBeVisible();
    expect(translation).toHaveAttribute("lang", "zh-Hans");
    expect(original.closest("li")).toHaveTextContent(`${english} — ${chinese}`);
    expect(youdao.getAllByRole("listitem")).toHaveLength(2);
    expect(youdao.getByText("They waved.")).toHaveAttribute("lang", "en");
    expect(youdao.getByText("已取得参考")).toBeVisible();
    expect(youdao.queryByText("未能取得资料")).not.toBeInTheDocument();
    for (const label of ["词性", "发音", "词形"]) {
      expect(youdao.getByText(label).nextElementSibling).toBeEmptyDOMElement();
    }
  }
);

it("常见译词预览按词义聚合并保留候选顺序", () => {
  const input: NextAgentInput = {
    run_id: "run",
    base_revision: 1,
    snapshot_id: "snapshot",
    headword: "cheap",
    target: "en-GB",
    sections: ["equivalents"],
    existing_pos: ["adjective", "adverb"],
    examples: [],
    senses: [
      { pos: "adjective", gloss: "价格低" },
      { pos: "adverb", gloss: "以低价" }
    ]
  };
  const { proposals } = result(input);
  proposals.equivalents = [
    { sense: 0, word: "便宜" },
    { sense: 1, word: "低价" },
    { sense: 0, word: "低价" },
    { sense: 0, word: "便宜" },
    {
      sense: 0,
      word: "廉价",
      suggestion: {
        commonness: 86.5,
        registers: [{ id: "written", name: "书面语" }],
        domains: [{ id: "retail", name: "零售" }]
      }
    }
  ];
  render(
    <GenerationResult
      section="equivalents"
      headword={input.headword}
      sources={[]}
      proposals={proposals}
      input={input}
      medium="zh-Hans"
      sectionLabel="简体中文常见译词"
    />
  );

  const first = within(screen.getByRole("region", { name: "词义 1 · 价格低" }));
  const second = within(
    screen.getByRole("region", { name: "词义 2 · 以低价" })
  );
  expect(
    first
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[lang]")?.textContent)
  ).toEqual(["便宜", "低价", "廉价"]);
  expect(second.getByRole("listitem")).toHaveTextContent("低价");
  const suggestion = within(first.getAllByRole("listitem")[2]!);
  for (const text of [
    "常见度",
    "86.5",
    "语体色彩",
    "书面语",
    "行业领域",
    "零售"
  ])
    expect(suggestion.getByText(text)).toBeVisible();
  expect(
    screen
      .getByRole("heading", { name: "简体中文常见译词候选" })
      .compareDocumentPosition(
        screen.getByRole("heading", { name: "词典参考" })
      ) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
});

it("已加载旧文案的页面仍可分别查看韦氏变形和各词性的候选", () => {
  const row = (
    form_type: AssistantCandidatePos["forms"][number]["form_type"],
    spelling: string
  ) => ({
    form_type,
    is_regular: true,
    uk: { spelling, dict_phonetic: "" },
    us: { spelling, dict_phonetic: "" }
  });
  const previousTranslations = {
    "zh-Hans": {
      adminLexiconFormGeneration: {
        entry_ai_dictionary_references: "词典参考",
        entry_ai_source_merriam: "韦氏",
        entry_ai_generated_forms: "生成词形"
      },
      adminLexiconDictionaryReference: { summary: "词条摘要" }
    }
  };
  render(
    <InterfaceI18nProvider resources={previousTranslations}>
      <GenerationResult
        section="forms"
        headword="center"
        sources={[
          {
            source: "Merriam-Webster",
            locator: "https://www.merriam-webster.com/dictionary/center",
            status: "found",
            excerpt:
              "center · 词性 noun、verb · 读音标记 ˈsen-tər · 词形 noun [] · 词形 verb [centered、centering、centred]"
          }
        ]}
        forms={[
          {
            pos: "noun",
            forms: [row("base", "center"), row("plural", "centers")]
          },
          {
            pos: "verb",
            forms: [
              row("base", "center"),
              row("third_person_singular", "centers"),
              row("present_participle", "centering"),
              row("past_tense", "centered"),
              row("past_participle", "centered")
            ]
          }
        ]}
      />
    </InterfaceI18nProvider>
  );
  fireEvent.click(screen.getByRole("tab", { name: "词典参考" }));
  fireEvent.click(screen.getByRole("button", { name: "韦氏" }));
  const webster = within(screen.getByRole("group", { name: "韦氏" }));
  const noun = within(webster.getByRole("group", { name: "名词" }));
  const verb = within(webster.getByRole("group", { name: "动词" }));
  expect(noun.getByText("本次未返回变形")).toBeVisible();
  expect(noun.queryByText("centered")).not.toBeInTheDocument();
  expect(verb.getByText("4 项")).toBeVisible();
  expect(verb.getAllByRole("listitem").map((item) => item.textContent)).toEqual(
    ["现在分词centering", "过去式centered", "过去分词centered", "centred"]
  );
  expect(webster.getByText("原站读音标记")).toBeVisible();

  fireEvent.click(screen.getByRole("tab", { name: "生成词形" }));
  const nounForms = within(screen.getByRole("table", { name: "生成词形" }));
  expect(nounForms.getByText("复数")).toBeVisible();
  expect(nounForms.queryByText("过去式")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "动词" }));
  const verbForms = within(screen.getByRole("table", { name: "生成词形" }));
  expect(verbForms.getByText("过去式")).toBeVisible();
  expect(verbForms.getByText("过去分词")).toBeVisible();
  expect(verbForms.queryByText("复数")).not.toBeInTheDocument();
});

it("重开语法面板只读旧候选，显式使用或刷新，并随方言切换隐藏旧结果", async () => {
  vi.stubGlobal("crypto", webcrypto);
  function grammar(input: NextAgentInput, pattern: string) {
    const response = result(input);
    response.steps = [{ section: "grammar", state: "completed", error: "" }];
    response.sources = [
      {
        source: "Oxford Learner’s Dictionaries",
        locator: "",
        excerpt:
          "Definition of tomorrow noun in Oxford Advanced Learner's Dictionary.",
        status: "found"
      },
      {
        source: "Cambridge Dictionary",
        locator: "",
        excerpt: "tomorrow · 句型 by + day",
        status: "found"
      }
    ];
    response.proposals.definitions = [];
    response.proposals.grammar = [{ pos: "noun", pattern, sub_pos: "N-COUNT" }];
    return response;
  }
  let sourceRunId = "previous-run";
  const refreshedTime = "2026-11-25T00:00:00Z";
  const lookup = vi.fn(async (_id: string, input: NextAgentInput) => ({
    candidate:
      input.target === "en-GB"
        ? {
            source_run_id: sourceRunId,
            generated_at:
              sourceRunId === "previous-run"
                ? "2026-11-24T00:00:00Z"
                : refreshedTime,
            result: grammar(
              input,
              sourceRunId === "previous-run" ? "by tomorrow" : "until tomorrow"
            )
          }
        : null
  }));
  const generate = vi.fn(async (_id: string, input: NextAgentInput) => {
    sourceRunId = input.run_id;
    return grammar(input, "until tomorrow");
  });
  const fillError = "草稿内容已超出数量限制，请缩小生成范围。";
  const onFill = vi
    .fn((_result: NextAgentResult) => true)
    .mockImplementationOnce(() => {
      throw new Error(fillError);
    });
  const props = {
    entryId: "entry",
    revision: 7,
    catalog: partOfSpeechCatalogFixture,
    draft,
    medium: "zh-Hans",
    target: "en-GB",
    sections: ["grammar" as const],
    contextVersion: "1",
    examples: [],
    disabled: false,
    generate,
    lookup,
    onFill,
    children: <SectionAI section="grammar" pos="noun" />
  };
  const ui = render(<GenerationPanel {...props} />);
  const open = () =>
    fireEvent.click(screen.getByRole("button", { name: "AI 生成语法结构" }));
  open();
  const candidates = within(
    await screen.findByRole("table", { name: "生成语法结构" })
  );
  expect(candidates.getByRole("rowheader", { name: "名词" })).toBeVisible();
  expect(candidates.getByRole("cell", { name: "可数名词" })).toBeVisible();
  expect(
    candidates.getByRole("columnheader", { name: "语法结构 · 英式" })
  ).toBeVisible();
  expect(candidates.getByRole("cell", { name: "by tomorrow" })).toBeVisible();
  const references = within(screen.getByRole("region", { name: "词典参考" }));
  expect(
    references.getByRole("button", { name: "剑桥", pressed: true })
  ).toBeVisible();
  expect(
    within(references.getByRole("group", { name: "剑桥" })).getByText(
      "已取得参考"
    )
  ).toBeVisible();
  const grammarReference = within(
    references.getByRole("region", { name: "语法参考" })
  );
  expect(
    within(grammarReference.getByRole("list", { name: "原站句型" })).getByText(
      "by + day"
    )
  ).toBeVisible();
  fireEvent.click(references.getByRole("button", { name: "有道" }));
  expect(references.getByRole("group", { name: "有道" })).toBeVisible();
  expect(references.queryByText("by + day")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("板块进度与来源"));
  expect(screen.getByText("生成于")).toBeVisible();
  expect(generate).not.toHaveBeenCalled();
  expect(onFill).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  open();
  expect(await screen.findByText("by tomorrow")).toBeVisible();
  expect(
    screen.getByRole("button", { name: "剑桥", pressed: true })
  ).toBeVisible();
  expect(lookup).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(screen.getByRole("alert")).toHaveTextContent(fillError);
  expect(screen.getByText("by tomorrow")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(screen.queryByText(fillError)).not.toBeInTheDocument();
  expect(onFill).toHaveBeenCalledTimes(2);

  fireEvent.click(screen.getByRole("button", { name: "重新生成" }));
  expect(await screen.findByText("until tomorrow")).toBeVisible();
  expect(generate).toHaveBeenCalledWith(
    "entry",
    expect.objectContaining({ force_refresh: true, existing_pos: ["noun"] }),
    expect.any(AbortSignal)
  );
  expect(onFill).toHaveBeenCalledTimes(2);

  await waitFor(() =>
    expect(screen.getByText("生成于").querySelector("time")).toHaveAttribute(
      "datetime",
      refreshedTime
    )
  );

  expect(lookup.mock.lastCall?.[1]).not.toHaveProperty("force_refresh");

  generate.mockImplementationOnce(async (_id, input) => {
    const failed = grammar(input, "");
    failed.steps = [
      { section: "grammar", state: "failed", error: "provider_error" }
    ];
    failed.proposals.grammar = [];
    return failed;
  });
  fireEvent.click(screen.getByRole("button", { name: "重新生成" }));
  expect(await screen.findByText("本次没有可回填的候选。")).toBeVisible();
  expect(screen.getByText("until tomorrow")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(onFill.mock.lastCall?.[0]).toMatchObject({
    proposals: { grammar: [{ pattern: "until tomorrow" }] }
  });

  lookup.mockResolvedValueOnce({ candidate: null });
  generate.mockRejectedValueOnce(new Error("生成服务暂不可用"));
  const beforeFailure = lookup.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "重新生成" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "生成服务暂不可用"
  );
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(beforeFailure + 1));
  fireEvent.click(screen.getByRole("button", { name: "一键配置" }));
  expect(onFill.mock.lastCall?.[0]).toMatchObject({
    proposals: { grammar: [{ pattern: "until tomorrow" }] }
  });

  ui.rerender(<GenerationPanel {...props} target="en-US" />);
  expect(screen.queryByText("until tomorrow")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "一键配置" })
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(lookup).toHaveBeenLastCalledWith(
      "entry",
      expect.objectContaining({ target: "en-US" }),
      expect.any(AbortSignal)
    )
  );

  generate.mockImplementationOnce(async (_id, input) => {
    const empty = grammar(input, "");
    empty.proposals.grammar = [];
    return empty;
  });
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "AI 生成语法结构"
    })
  );
  expect(await screen.findByText("没有语法结构候选")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "一键配置" })
  ).not.toBeInTheDocument();
});

async function openEditableForms(
  ask: import("@tsz/api-client").AskFormCandidate,
  generate: import("@/pages/LexiconNext").LexiconNextRequests["generate"] = vi.fn(),
  locale: "zh-Hans" | "zh-Hant" | "en-US" = "zh-Hans"
) {
  vi.stubGlobal("crypto", webcrypto);
  const forms = ["base", "past_tense", "past_participle"].map((form_type) => {
    const value =
      form_type === "base"
        ? { spelling: "make up", dict_phonetic: "/meɪk ʌp/" }
        : { spelling: "made up", dict_phonetic: "/meɪd ʌp/" };
    return { form_type, is_regular: false, uk: value, us: value };
  });
  const onFill = vi.fn((_result: NextAgentResult) => true);
  render(
    <InterfaceI18nProvider locale={locale}>
      <GenerationPanel
        entryId="entry"
        revision={1}
        draft={{ ...draft, headword: "make up" }}
        catalog={partOfSpeechCatalogFixture}
        medium="zh-Hans"
        target="en-GB"
        sections={["forms"]}
        contextVersion="1"
        examples={[]}
        disabled={false}
        generate={generate}
        lookup={async (_, input) => ({
          candidate: {
            source_run_id: "source",
            generated_at: "2026-12-13T00:00:00Z",
            result: {
              ...result(input),
              steps: [{ section: "forms", state: "completed", error: "" }],
              proposals: {
                ...result(input).proposals,
                definitions: [],
                forms: [{ pos: "verb", forms }]
              }
            }
          }
        })}
        askFormCandidate={ask}
        onFill={onFill}
      >
        <SectionAI section="forms" />
      </GenerationPanel>
    </InterfaceI18nProvider>
  );
  fireEvent.click(screen.getByRole("button"));
  fireEvent.click(
    await screen.findByRole("button", {
      name:
        locale === "en-US"
          ? "Ask about the American pronunciation of past_participle"
          : locale === "zh-Hant"
            ? "詢問過去分詞美式音標"
            : "询问过去分词美式音标"
    })
  );
  return { onFill, forms };
}

it.each([
  {
    locale: "en-US",
    heading: "British pronunciation",
    ask: "Check pronunciation",
    edit: "Edit past_participle",
    spelling: "American spelling",
    apply: "Apply to candidate",
    invalid: "Check the spelling",
    cancel: "Cancel edit",
    preview: "Preview changes",
    confirm: "Apply to draft",
    region: "Review past_participle",
    discard: "Discard suggestion",
    reset: "Reset all",
    stay: "Continue reviewing",
    retry: "Reset all changes?"
  },
  {
    locale: "zh-Hant",
    heading: "英式發音",
    ask: "檢查發音",
    edit: "編輯過去分詞",
    spelling: "美式拼寫",
    apply: "套用至候選",
    invalid: "請檢查拼寫",
    cancel: "取消編輯",
    preview: "預覽配置",
    confirm: "確認寫入草稿",
    region: "過去分詞核對",
    discard: "放棄建議",
    reset: "恢復原始結果",
    stay: "繼續核對",
    retry: "恢復原始結果？"
  }
] as const)("逐条核对及确认操作跟随界面语言 $locale", async (copy) => {
  const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
    async (_, q) => ({
      request_id: q.request_id,
      candidate_revision: q.candidate_revision,
      answer: "Keep this response verbatim.",
      sources: [],
      result_type: "proposal",
      changes: [
        {
          dialect: "us",
          field: "dict_phonetic",
          before: "/meɪd ʌp/",
          after: "/meɪd ˈʌp/"
        }
      ]
    })
  );
  const { onFill } = await openEditableForms(ask, vi.fn(), copy.locale);
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  expect(
    screen.getByRole("columnheader", { name: copy.heading })
  ).toBeVisible();
  expect(screen.getByRole("region", { name: copy.region })).toBeVisible();
  click(copy.ask);
  await screen.findByText("Keep this response verbatim.");
  expect(ask.mock.calls[0]?.[1]).toMatchObject({
    question: copy.ask,
    target: { dialect: "us", field: "dict_phonetic" }
  });
  click(copy.reset);
  expect(screen.getByText(copy.retry)).toBeVisible();
  click(copy.stay);
  click(copy.discard);
  click(copy.edit);
  fireEvent.change(screen.getByRole("textbox", { name: copy.spelling }), {
    target: { value: " " }
  });
  click(copy.apply);
  expect(screen.getByRole("alert")).toHaveTextContent(copy.invalid);
  click(copy.cancel);
  click(copy.preview);
  expect(onFill).not.toHaveBeenCalled();
  click(copy.confirm);
  expect(onFill).toHaveBeenCalledOnce();
});
it("同拼写的词形独立追问，采纳仅调整美音，确认配置前不写草稿", async () => {
  const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
    async (_, q) => ({
      request_id: q.request_id,
      candidate_revision: q.candidate_revision,
      answer: q.history.length ? "可以调整" : "过去分词用作非谓语",
      result_type: q.history.length ? "proposal" : "answer",
      sources: [],
      changes: q.history.length
        ? [
            {
              dialect: "us",
              field: "dict_phonetic",
              before: "/meɪd ʌp/",
              after: "/meɪd ˈʌp/"
            }
          ]
        : []
    })
  );
  const { onFill, forms } = await openEditableForms(ask);
  const send = (value: string) => {
    fireEvent.change(screen.getByLabelText("向 AI 提问"), {
      target: { value }
    });
    fireEvent.click(screen.getByRole("button", { name: "发送" }));
  };
  send("为什么？");
  expect(await screen.findByText("过去分词用作非谓语")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "询问过去式美式音标" }));
  expect(screen.queryByText("过去分词用作非谓语")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "询问过去分词美式音标" }));
  send("加重音");
  fireEvent.click(await screen.findByRole("button", { name: "采纳修改" }));
  expect(ask.mock.calls[1]?.[1]).toMatchObject({
    source_run_id: "source",
    target: {
      pos: "verb",
      form_type: "past_participle",
      dialect: "us",
      field: "dict_phonetic"
    },
    history: [
      { role: "user", content: "为什么？" },
      { role: "assistant", content: "过去分词用作非谓语" }
    ]
  });
  fireEvent.click(screen.getByRole("button", { name: "预览配置" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  const updated = onFill.mock.calls[0]?.[0].proposals.forms[0]!.forms;
  expect(updated).toEqual([
    forms[0],
    forms[1],
    { ...forms[2], us: { spelling: "made up", dict_phonetic: "/meɪd ˈʌp/" } }
  ]);
  expect(forms[2]!.us.dict_phonetic).toBe("/meɪd ʌp/");
});

it("手动调整使迟到的 AI 建议失效，撤销恢复上一版", async () => {
  const pending = deferred<void>();
  await openEditableForms(async (_, q) => {
    await pending.promise;
    return {
      request_id: q.request_id,
      candidate_revision: q.candidate_revision,
      answer: "迟到的建议",
      sources: [],
      result_type: "proposal",
      changes: [
        {
          dialect: "us",
          field: "dict_phonetic",
          before: "/meɪd ʌp/",
          after: "/meɪd ˈʌp/"
        }
      ]
    };
  });
  fireEvent.click(screen.getByRole("button", { name: "检查发音" }));
  fireEvent.click(screen.getByRole("button", { name: "编辑过去分词" }));
  fireEvent.change(screen.getByLabelText("美式词典音标"), {
    target: { value: "/meɪd ˈʌp/" }
  });
  fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
  await act(async () => pending.resolve());
  expect(screen.queryByText("迟到的建议")).not.toBeInTheDocument();
  expect(screen.getByText("手动修改")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "撤销" }));
  fireEvent.click(screen.getByRole("button", { name: "编辑过去分词" }));
  expect(screen.getByLabelText("美式词典音标")).toHaveValue("/meɪd ʌp/");
});

it("仅解释的追问保留待确认建议，可放弃并恢复所有调整", async () => {
  const { onFill } = await openEditableForms(async (_, q) => ({
    request_id: q.request_id,
    candidate_revision: q.candidate_revision,
    answer: q.history.length ? "解释依据" : "重音调整",
    result_type: q.history.length ? "answer" : "proposal",
    sources: [],
    changes: q.history.length
      ? []
      : [
          {
            dialect: "us",
            field: "dict_phonetic",
            before: "/meɪd ʌp/",
            after: "/meɪd ˈʌp/"
          }
        ]
  }));
  fireEvent.click(screen.getByRole("button", { name: "检查发音" }));
  await screen.findByRole("button", { name: "采纳修改" });
  fireEvent.click(screen.getByRole("button", { name: "解释原因" }));
  await screen.findByText("解释依据");
  expect(screen.getByRole("button", { name: "预览配置" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "放弃建议" }));
  fireEvent.click(screen.getByRole("button", { name: "编辑过去分词" }));
  fireEvent.change(screen.getByRole("textbox", { name: "美式拼写" }), {
    target: { value: "made UP" }
  });
  fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
  fireEvent.click(screen.getByRole("button", { name: "恢复原始结果" }));
  fireEvent.click(screen.getByRole("button", { name: "确认恢复" }));
  expect(screen.queryByText("made UP")).not.toBeInTheDocument();
  expect(onFill).not.toHaveBeenCalled();
});

it.each(["/bæŋk/", ""])(
  "一键配置后重开和保存后重载都按原词性范围恢复候选，用草稿美音继续追问（英音 %s）",
  async (ukIpa) => {
    vi.stubGlobal("crypto", webcrypto);
    const generate = vi.fn();
    const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
      async (_, q) => ({
        request_id: q.request_id,
        candidate_revision: q.candidate_revision,
        result_type: "answer",
        answer: "核对完成",
        changes: [],
        sources: []
      })
    );
    const variant = { spelling: "bank", dict_phonetic: "/bæŋk/" };
    const lookup = vi.fn(async (_: string, input: NextAgentInput) => {
      const value = result(input);
      value.steps = [{ section: "forms", state: "completed", error: "" }];
      value.proposals.forms = [
        {
          pos: "noun",
          forms: [
            { form_type: "base", is_regular: true, uk: variant, us: variant }
          ]
        }
      ];
      return {
        candidate: input.existing_pos.length
          ? null
          : {
              source_run_id: "initial",
              generated_at: "2026-12-13T00:00:00Z",
              result: value
            }
      };
    });
    let saved: NextDraft = { ...draft, headword: "bank" };
    function Host({ revision }: { revision: number }) {
      const [local, setLocal] = useState(saved);
      return (
        <GenerationPanel
          entryId="bank"
          revision={revision}
          draft={local}
          catalog={partOfSpeechCatalogFixture}
          medium="zh-Hans"
          target="en-GB"
          sections={["forms"]}
          contextVersion="1"
          examples={[]}
          disabled={false}
          generate={generate}
          lookup={lookup}
          askFormCandidate={ask}
          onFill={(value, binding) => {
            saved = fillGeneratedDraft(
              local,
              value,
              partOfSpeechCatalogFixture,
              "en-GB",
              "zh-Hans",
              "actor",
              [],
              {},
              [],
              binding
            ).draft;
            setLocal(saved);
            return true;
          }}
        >
          <SectionAI section="forms" />
        </GenerationPanel>
      );
    }
    const ui = render(<Host revision={1} />);
    const open = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "AI 生成词形与发音" })
      );
    open();
    fireEvent.click(await screen.findByRole("button", { name: "编辑原形" }));
    fireEvent.change(screen.getByLabelText("英式词典音标"), {
      target: { value: ukIpa }
    });
    fireEvent.change(screen.getByLabelText("美式词典音标"), {
      target: { value: "/bɛŋk/" }
    });
    fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
    fireEvent.click(screen.getByRole("button", { name: "预览配置" }));
    fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
    const verify = async () => {
      const button = await screen.findByRole("button", {
        name: "询问原形美式音标"
      });
      expect(button).toHaveTextContent("bɛŋk");
    };
    await verify();
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    open();
    await verify();
    ui.unmount();
    render(<Host revision={2} />);
    open();
    await verify();
    fireEvent.click(screen.getByRole("button", { name: "询问原形美式音标" }));
    fireEvent.click(screen.getByRole("button", { name: "核对词典" }));
    await screen.findByText("核对完成");
    expect(ask.mock.calls[0]?.[1]).toMatchObject({
      generation: { base_revision: 2, existing_pos: [] },
      current: {
        uk: { dict_phonetic: ukIpa },
        us: { dict_phonetic: "/bɛŋk/" }
      },
      source_run_id: "initial"
    });
    expect(generate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    lookup.mockResolvedValue({ candidate: null });
    open();
    expect(
      await screen.findByRole("table", { name: "当前草稿词形" })
    ).toHaveTextContent("bɛŋk");
    expect(
      screen.queryByRole("button", { name: "预览配置" })
    ).not.toBeInTheDocument();
  }
);

it("复用缓存时，迟到的来源回查不会清空手动修改，问答等待来源确认", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const delayed = deferred<void>();
  const value = { spelling: "bank", dict_phonetic: "/bæŋk/" };
  const make = (input: NextAgentInput) => {
    const data = result(input);
    data.steps = [{ section: "forms", state: "completed", error: "" }];
    data.proposals.forms = [
      {
        pos: "noun",
        forms: [{ form_type: "base", is_regular: true, uk: value, us: value }]
      }
    ];
    return data;
  };
  let count = 0;
  const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
    async (_, q) => ({
      request_id: q.request_id,
      candidate_revision: q.candidate_revision,
      result_type: "answer",
      answer: "核对完成",
      changes: [],
      sources: []
    })
  );
  render(
    <GenerationPanel
      entryId="bank"
      revision={1}
      draft={{ ...draft, headword: "bank" }}
      catalog={partOfSpeechCatalogFixture}
      medium="zh-Hans"
      target="en-GB"
      sections={["forms"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={async (_, input) => make(input)}
      lookup={async (_, input) => {
        if (!count++) return { candidate: null };
        await delayed.promise;
        return {
          candidate: {
            source_run_id: "reused",
            generated_at: "2026-12-13T00:00:00Z",
            result: make(input)
          }
        };
      }}
      askFormCandidate={ask}
      onFill={() => false}
    >
      <SectionAI section="forms" />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成词形与发音" }));
  fireEvent.click(await screen.findByRole("button", { name: "开始生成" }));
  fireEvent.click(await screen.findByRole("button", { name: "编辑原形" }));
  fireEvent.change(screen.getByLabelText("美式词典音标"), {
    target: { value: "/bɛŋk/" }
  });
  fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
  expect(screen.getByRole("button", { name: "核对词典" })).toBeDisabled();
  await act(async () => delayed.resolve());
  expect(screen.getByText("手动修改")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "核对词典" }));
  await screen.findByText("核对完成");
  expect(ask.mock.calls[0]?.[1]).toMatchObject({
    source_run_id: "reused",
    current: { us: { dict_phonetic: "/bɛŋk/" } }
  });
});

it("中文输入法选词和换行不发问，Enter 发送且请求期间不重复发送", async () => {
  const pending = deferred<void>();
  const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
    async (_, q) => {
      await pending.promise;
      return {
        request_id: q.request_id,
        candidate_revision: q.candidate_revision,
        answer: "已核对读音",
        sources: [],
        result_type: "answer",
        changes: []
      };
    }
  );
  await openEditableForms(ask);
  const input = screen.getByLabelText("向 AI 提问");
  fireEvent.change(input, { target: { value: "为什么重读？" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
  expect(ask).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(ask).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "预览配置" })).toBeDisabled();
  await act(async () => pending.resolve());
  expect(await screen.findByText("已核对读音")).toBeVisible();
  expect(input).toHaveValue("");
});

it("写入失败保留配置预览，允许核对后重试", async () => {
  const { onFill } = await openEditableForms(vi.fn());
  onFill.mockImplementationOnce(() => {
    throw new Error("草稿内容超出限制");
  });
  fireEvent.click(screen.getByRole("button", { name: "预览配置" }));
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  const modal = screen
    .getByRole("button", { name: "确认写入草稿" })
    .closest<HTMLElement>('[role="dialog"]')!;
  const preview = within(modal);
  expect(preview.getByRole("alert")).toHaveTextContent("草稿内容超出限制");
  fireEvent.click(preview.getByRole("button", { name: "确认写入草稿" }));
  expect(modal).not.toBeInTheDocument();
  expect(onFill).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("button", { name: "返回编辑器保存" })).toBeEnabled();
});

it.each(["失败", "停止"])(
  "重新生成首个响应前%s，保留已修改的词形与对话",
  async (reason) => {
    const refresh = deferred<NextAgentResult>();
    const generate = vi.fn(() => refresh.promise);
    await openEditableForms(
      async (_, q) => ({
        request_id: q.request_id,
        candidate_revision: q.candidate_revision,
        answer: "这是原对话",
        changes: [],
        sources: [],
        result_type: "answer"
      }),
      generate
    );
    fireEvent.click(screen.getByRole("button", { name: "检查发音" }));
    await screen.findByText("这是原对话");
    fireEvent.click(screen.getByRole("button", { name: "编辑过去分词" }));
    fireEvent.change(screen.getByLabelText("美式词典音标"), {
      target: { value: "/meɪd ˈʌp/" }
    });
    fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
    fireEvent.click(screen.getByRole("button", { name: "重新生成" }));
    fireEvent.click(screen.getByRole("button", { name: "重新生成全部" }));
    await waitFor(() => expect(generate).toHaveBeenCalledOnce());
    if (reason === "停止")
      fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
    await act(async () => refresh.reject(new Error("生成未完成")));
    await screen.findByRole("button", {
      name: reason === "停止" ? "继续生成" : "重试生成"
    });
    expect(
      screen.getByRole("button", { name: "询问过去分词美式音标" })
    ).toHaveTextContent("meɪd ˈʌp");
    expect(screen.getByText("这是原对话")).toBeVisible();
  }
);

function exampleResult(input: NextAgentInput) {
  const view = result(input);
  view.steps = [{ section: "examples", state: "completed", error: "" }];
  view.proposals.definitions = [];
  view.proposals.examples = [
    { sense: 0, text: "See you tomorrow.", level: "B1" },
    { sense: 0, text: "Come tomorrow.", level: "A2" },
    { sense: 0, text: "Leave tomorrow.", level: "A1" }
  ];
  view.proposals.translations = [
    { example: 0, text: "明天见。" },
    { example: 1, text: "明天来。" },
    { example: 2, text: "明天走。" }
  ];
  return view;
}
const exampleDraft: NextDraft = {
  ...draft,
  senses: [
    {
      id: "time",
      part_of_speech: "adverb",
      definitions: [],
      equivalents: [{ id: "gloss", locale: "zh-Hans", text: "明天" }],
      sentence_ids: ["shared"]
    }
  ]
};
function examplePanel() {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    exampleResult(input)
  );
  const lookup = vi.fn(async (_id: string, input: NextAgentInput) => ({
    candidate: {
      source_run_id: "cached",
      generated_at: "2026-11-25T01:00:00Z",
      result: exampleResult(input)
    }
  }));
  const onFill = vi.fn((view: NextAgentResult) =>
    fillGeneratedDraft(
      exampleDraft,
      view,
      partOfSpeechCatalogFixture,
      "en-GB",
      "zh-Hans",
      "editor",
      [],
      {},
      [],
      { section: "examples", senseId: "time" }
    )
  );
  const props = {
    entryId: "entry",
    revision: 1,
    draft: exampleDraft,
    medium: "zh-Hans",
    target: "en-GB",
    contextVersion: "1",
    examples: [],
    disabled: false,
    generate,
    lookup,
    sectionCandidatesAvailable: true,
    onFill: (view: NextAgentResult) => !!onFill(view)
  };
  return { props, generate, lookup, onFill };
}
function exampleTrigger() {
  return (
    <GenerationSenseScope id="time" label="词义 1">
      <SectionAI section="examples" />
    </GenerationSenseScope>
  );
}
function openExampleStudio(missing = false) {
  const { props, generate } = examplePanel();
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValue("Come tomorrow.");
  vi.spyOn(lexiconStudio.scale, "receipt").mockRejectedValue(
    new Error("no receipt")
  );
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      lookup={undefined}
      chat={chat}
      configuredExamples={
        missing
          ? []
          : [
              {
                id: "shared",
                text: "See you tomorrow.",
                level: "B1",
                translation: "明天见。"
              }
            ]
      }
      askExampleCandidate={vi.fn()}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const input = screen.getByRole("textbox", { name: "询问例句" });
  return {
    chat,
    generate,
    send: async (value: string) => {
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
      await screen.findByText("Come tomorrow.");
    }
  };
}

it("迷你工作台的分级例句只试写当前板块，不启动整词分级释义校验", async () => {
  const { chat, send, generate } = openExampleStudio();
  await send("/preview A1 到 C2 每级各写一句");
  expect(chat.mock.calls[0]![0].mode).toBe("preview");
  expect(chat.mock.calls[0]![0].graded).not.toBe(true);
  expect(screen.getByRole("button", { name: "预览改动" })).toBeEnabled();
  expect(generate).not.toHaveBeenCalled();
});

it("迷你工作台可在回复下核对例句数量与译文偏好，正式预览使用确认的选项", async () => {
  const { send, generate } = openExampleStudio();
  expect(screen.queryByText("生成偏好")).toBeNull();
  await send("生成两条例句并配中文译文");
  fireEvent.click(screen.getByText("生成偏好"));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "生成数量" }));
  fireEvent.click(
    await screen.findByText("2", { selector: ".ui-select-item-option-content" })
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "同时生成译文" }));
  await previewStudioReply();
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  expect(generate.mock.calls[0]![1]).toMatchObject({
    sections: ["examples"],
    example_options: { count: 2, translate: true }
  });
});

it("迷你工作台在关联例句缺失时说明恢复方法并阻止正式预览", async () => {
  const { send, generate } = openExampleStudio(true);
  await send("写一句例句");
  expect(screen.getByText(/有关联例句未加载/)).toBeVisible();
  expect(screen.getByRole("button", { name: "预览改动" })).toBeDisabled();
  expect(generate).not.toHaveBeenCalled();
});

it("按当前词义核对例句，排除已有共享例句，按原索引重排译文，预览后只写入所选行", async () => {
  const { props, generate, onFill } = examplePanel();
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      configuredExamples={[
        {
          id: "shared",
          text: "See you tomorrow.",
          level: "B1",
          translation: "明天见。"
        }
      ]}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(await dialog.findByText("明天")).toBeVisible();
  expect(
    await dialog.findByRole("checkbox", { name: "See you tomorrow." })
  ).toBeDisabled();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Leave tomorrow." }));
  fireEvent.click(dialog.getByRole("button", { name: "预览配置" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  const filled = onFill.mock.results[0]!.value;
  expect(filled.resources).toHaveLength(1);
  expect(filled.resources[0].draft.variants[0]).toMatchObject({
    content: { text: "Come tomorrow." },
    translations: [{ content: { text: "明天来。" } }]
  });
  expect(filled.draft.senses[0].sentence_ids[0]).toBe("shared");
  expect(dialog.getByRole("button", { name: "返回编辑器保存" })).toBeEnabled();
});
it("例句改写后须重新核对译文，撤销恢复原文，草稿版本变化取消预览", async () => {
  const { props, onFill } = examplePanel();
  function panel(revision: number) {
    return (
      <GenerationPanel {...props} revision={revision} sections={["examples"]}>
        {exampleTrigger()}
      </GenerationPanel>
    );
  }
  const page = render(panel(1));
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(
    await dialog.findByRole("button", { name: "编辑Come tomorrow." })
  );
  fireEvent.change(dialog.getByLabelText("例句正文"), {
    target: { value: "Please come tomorrow." }
  });
  fireEvent.click(dialog.getByRole("button", { name: "应用到候选" }));
  expect(dialog.getByRole("button", { name: "预览配置" })).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "撤销修改" }));
  expect(
    dialog.getByRole("checkbox", { name: "Come tomorrow." })
  ).toBeChecked();
  fireEvent.click(dialog.getByRole("button", { name: "预览配置" }));
  page.rerender(panel(2));
  expect(screen.queryByRole("button", { name: "确认写入草稿" })).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
});
it("生成偏好和逐句提问绑定原始候选，采纳后不改其他例句", async () => {
  const { props, generate, onFill } = examplePanel();
  const ask = vi.fn<import("@tsz/api-client").AskExampleCandidate>(
    async (_id, input) => ({
      request_id: input.request_id,
      candidate_revision: input.candidate_revision,
      result_type: "proposal",
      answer: "更礼貌",
      sources: [],
      changes: [
        {
          field: "text",
          before: "Come tomorrow.",
          after: "Please come tomorrow."
        },
        { field: "translation", before: "明天来。", after: "请明天来。" }
      ]
    })
  );
  const lookup = vi.fn(async (_id: string, input: NextAgentInput) => ({
    candidate:
      (input as import("@tsz/types").ExampleAssistantInput["generation"])
        .example_options?.scene === "校园"
        ? {
            source_run_id: input.run_id,
            generated_at: "2026-11-25T01:00:00Z",
            result: exampleResult(input)
          }
        : null
  }));
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      lookup={lookup}
      askExampleCandidate={ask}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByText("生成偏好"));
  fireEvent.change(dialog.getByLabelText("场景要求"), {
    target: { value: "校园" }
  });
  fireEvent.click(dialog.getByRole("checkbox", { name: "同时生成译文" }));
  const start = dialog.getByRole("button", { name: "开始生成" });
  await waitFor(() => expect(start).toBeEnabled());
  fireEvent.click(start);
  const question = await dialog.findByRole("button", {
    name: "询问Come tomorrow."
  });
  await waitFor(() => expect(question).toBeEnabled());
  expect(generate.mock.calls[0]?.[1]).toMatchObject({
    example_options: { scene: "校园", translate: true }
  });
  fireEvent.click(question);
  const input = dialog.getByLabelText("向 AI 提问");
  fireEvent.change(input, { target: { value: "改得更礼貌" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true, keyCode: 229 });
  expect(ask).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  const accept = await dialog.findByRole("button", { name: "采纳修改" });
  expect(ask.mock.calls[0]?.[1]).toMatchObject({
    target: { index: 1 },
    generation: { example_options: { scene: "校园" } }
  });
  expect(dialog.getByRole("button", { name: "预览配置" })).toBeDisabled();
  fireEvent.click(accept);
  fireEvent.click(dialog.getByRole("button", { name: "预览配置" }));
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  expect(
    onFill.mock.calls[0]?.[0].proposals.examples.map((e) => e.text)
  ).toEqual(["Leave tomorrow.", "Please come tomorrow.", "See you tomorrow."]);
  expect(onFill.mock.calls[0]?.[0].proposals.translations[1]).toEqual({
    example: 1,
    text: "请明天来。"
  });
});

it("偏好升级后仍可读原范围的旧候选，重试失败保留本次修改和提问来源", async () => {
  const { props, generate } = examplePanel();
  const lookup = vi.fn(
    async (
      _id: string,
      input: import("@tsz/types").ExampleAssistantInput["generation"]
    ) => ({
      candidate: input.example_options
        ? null
        : {
            source_run_id: "legacy",
            generated_at: "2026-11-25T01:00:00Z",
            result: exampleResult(input)
          }
    })
  );
  generate.mockRejectedValue(new Error("无法生成"));
  const ask = vi.fn<import("@tsz/api-client").AskExampleCandidate>();
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      askExampleCandidate={ask}
      lookup={lookup}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(
    await dialog.findByRole("button", { name: "编辑Come tomorrow." })
  );
  fireEvent.change(dialog.getByLabelText("例句正文"), {
    target: { value: "Please come tomorrow." }
  });
  fireEvent.click(dialog.getByRole("button", { name: "应用到候选" }));
  fireEvent.click(dialog.getByRole("button", { name: "译文无误" }));
  fireEvent.click(dialog.getByRole("button", { name: "重新生成" }));
  fireEvent.click(screen.getByRole("button", { name: "重新生成全部" }));
  expect(await dialog.findByText("无法生成")).toBeVisible();
  expect(
    dialog.getByRole("checkbox", { name: "Please come tomorrow." })
  ).toBeChecked();
  expect(
    dialog.getByRole("button", { name: "询问Please come tomorrow." })
  ).toBeEnabled();
  expect(generate).toHaveBeenCalledTimes(1);
});
it("逐句助手停止后忽略迟到响应，切换候选不会串用对话", async () => {
  const { props } = examplePanel();
  const response = deferred<import("@tsz/types").ExampleAssistantResponse>();
  const ask = vi
    .fn<import("@tsz/api-client").AskExampleCandidate>()
    .mockReturnValueOnce(response.promise);
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      askExampleCandidate={ask}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(
    await dialog.findByRole("button", { name: "询问Come tomorrow." })
  );
  const input = dialog.getByLabelText("向 AI 提问");
  fireEvent.change(input, { target: { value: "解释原因" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(dialog.getByRole("button", { name: "预览配置" })).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: /^停止/ }));
  expect(ask.mock.calls[0]?.[2].aborted).toBe(true);
  fireEvent.click(dialog.getByRole("button", { name: "询问Leave tomorrow." }));
  expect(dialog.getByLabelText("向 AI 提问")).toHaveValue("");
  await act(async () =>
    response.resolve({
      request_id: ask.mock.calls[0]![1].request_id,
      candidate_revision: 0,
      result_type: "answer",
      answer: "迟到内容",
      changes: [],
      sources: []
    })
  );
  fireEvent.click(dialog.getByRole("button", { name: "询问Come tomorrow." }));
  expect(dialog.getByLabelText("向 AI 提问")).toHaveValue("解释原因");
  expect(dialog.queryByText("迟到内容")).toBeNull();
});

it("筛选全选只影响当前等级，预览保留草稿实际译文和等级，不把同批重复写入", async () => {
  const { props, onFill } = examplePanel();
  const lookup = async (_id: string, input: NextAgentInput) => {
    const view = exampleResult(input);
    view.proposals.examples.push({
      sense: 0,
      text: "COME  tomorrow.",
      level: "B2"
    });
    return {
      candidate: {
        source_run_id: "cached",
        generated_at: "2026-11-25T01:00:00Z",
        result: view
      }
    };
  };
  render(
    <GenerationPanel
      {...props}
      sections={["examples"]}
      lookup={lookup}
      configuredExamples={[
        {
          id: "shared",
          text: "See you tomorrow.",
          level: "C1",
          translation: "明日再见。"
        }
      ]}
    >
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(await dialog.findByRole("button", { name: "A1 · 1" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: "全选" }));
  fireEvent.click(dialog.getByRole("button", { name: "预览配置" }));
  const preview = within(
    screen
      .getByRole("button", { name: "确认写入草稿" })
      .closest<HTMLElement>('[role="dialog"]')!
  );
  expect(preview.getByText("明日再见。")).toBeVisible();
  expect(preview.getByText("C1")).toBeVisible();
  fireEvent.click(preview.getByRole("button", { name: "确认写入草稿" }));
  expect(onFill.mock.calls[0]?.[0].proposals.examples).toEqual([
    { sense: 0, text: "Come tomorrow.", level: "A2" }
  ]);
});

it("无效例句结果在抽屉内显示失败原因，允许重试且旧候选仍可核对", async () => {
  const { props, generate } = examplePanel();
  generate.mockImplementation(async (_, input) => {
    const view = exampleResult(input);
    view.steps = [
      { section: "examples", state: "failed", error: "invalid_output" }
    ];
    view.proposals.examples = [];
    view.proposals.translations = [];
    return view;
  });
  render(
    <GenerationPanel {...props} sections={["examples"]}>
      {exampleTrigger()}
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "AI 生成例句" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(await dialog.findByRole("button", { name: "重新生成" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent(
    "候选内容未通过校验"
  );
  expect(dialog.getByRole("button", { name: "重试生成" })).toBeEnabled();
  expect(
    dialog.getByRole("checkbox", { name: "Come tomorrow." })
  ).toBeChecked();
});

it("工作台模板只对本次明确选择的生成生效", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const generate = vi.fn(async (_id: string, input: NextAgentInput) =>
    result(input)
  );
  const loadStudio = vi.fn(async () => ({
    revision: 2,
    document: JSON.stringify({
      format: 1,
      threads: [],
      library: [],
      templates: [
        {
          id: "v1",
          name: "小学",
          section: "definitions",
          version: 1,
          text: "用 A1 词汇"
        }
      ]
    })
  }));
  render(
    <GenerationPanel
      entryId="entry"
      revision={1}
      draft={draft}
      medium="zh-Hans"
      target="en-GB"
      sections={["definitions"]}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      onFill={() => true}
      loadStudio={loadStudio}
    >
      <EntryAssistantButton />
    </GenerationPanel>
  );
  fireEvent.click(screen.getByRole("button", { name: "词条助手" }));
  expect(loadStudio).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("选择模板"));
  fireEvent.click(await screen.findByRole("checkbox", { name: /小学/ }));
  fireEvent.change(screen.getByLabelText("本次补充要求"), {
    target: { value: "校园场景" }
  });
  fireEvent.click(screen.getByRole("button", { name: "生成整个词条" }));
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  expect(generate.mock.calls[0]?.[1]).toMatchObject({
    studio_instructions: "[definitions] 用 A1 词汇\n\n校园场景"
  });
});

async function previewStudioReply() {
  const preview = await screen.findByRole("button", { name: "预览改动" });
  await waitFor(() => expect(preview).toBeEnabled());
  fireEvent.click(preview);
}
function openFormChat(
  chat: typeof import("@/lib/auth").lexiconStudio.chat,
  withLookup = true,
  lookup = vi.fn(async () => ({ candidate: null })),
  overrides: Partial<ComponentProps<typeof GenerationPanel>> = {}
) {
  vi.stubGlobal("crypto", webcrypto);
  vi.spyOn(lexiconStudio.scale, "receipt").mockImplementation(
    async ({ request_id }) => ({
      request_id,
      call_id: crypto.randomUUID(),
      input_tokens: 42,
      output_tokens: 8,
      duration_ms: 1000,
      cache_hit_tokens: 0,
      cache_miss_tokens: 42
    })
  );
  const generate = vi.fn(async (_: string, input: NextAgentInput) => {
    const data = result(input);
    data.steps = [{ section: "forms", state: "completed", error: "" }];
    data.proposals.definitions = [];
    const value = { spelling: input.headword, dict_phonetic: "/bæŋk/" };
    data.proposals.forms = [
      {
        pos: "noun",
        forms: [{ form_type: "base", is_regular: true, uk: value, us: value }]
      }
    ];
    return data;
  });
  const onFill = vi.fn<ComponentProps<typeof GenerationPanel>["onFill"]>(
    () => true
  );
  const view = (word: string) => (
    <GenerationPanel
      entryId={word}
      revision={1}
      draft={{ ...draft, headword: word }}
      medium="zh-Hans"
      target="en-GB"
      sections={["forms"]}
      catalog={partOfSpeechCatalogFixture}
      contextVersion="1"
      examples={[]}
      disabled={false}
      generate={generate}
      lookup={withLookup ? lookup : undefined}
      askFormCandidate={withLookup ? vi.fn() : undefined}
      chat={chat}
      onFill={onFill}
      {...overrides}
    >
      <SectionAI section="forms" />
    </GenerationPanel>
  );
  const { rerender } = render(view("bank"));
  fireEvent.click(screen.getByRole("button", { name: "AI 生成词形与发音" }));
  const input = () => screen.getByRole("textbox", { name: "询问词形与发音" });
  function send(text: string) {
    fireEvent.change(input(), { target: { value: text } });
    fireEvent.keyDown(input(), { key: "Enter" });
  }
  return {
    generate,
    onFill,
    input,
    send,
    changeEntry: () => rerender(view("take"))
  };
}

it("迷你工作台按一次 Escape 只收起技能列表，再按一次才关闭抽屉", async () => {
  const { input } = openFormChat(vi.fn(), false);
  fireEvent.change(input(), { target: { value: "/" } });
  expect(screen.getByRole("listbox", { name: "技能" })).toBeVisible();
  fireEvent.keyDown(input(), { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(input()).toHaveValue("/");
  fireEvent.keyDown(input(), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("词形入口直接打开单一工作台，普通提问不启动正式生成", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValue("核对了拼写");
  const { send, generate, onFill } = openFormChat(chat, false);
  const panel = within(screen.getByRole("dialog"));
  expect(panel.getAllByRole("textbox")).toHaveLength(1);
  expect(panel.queryByText("选择模板")).toBeNull();
  expect(panel.queryByRole("checkbox", { name: "同时生成候选" })).toBeNull();
  expect(
    panel.queryByRole("button", {
      name: /查词典|生成候选|本次生成要求|查看候选|预览改动/
    })
  ).toBeNull();
  send("核对拼写");
  await panel.findByText("核对了拼写");
  expect(generate).not.toHaveBeenCalled();
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole("button", { name: "预览改动" }));
  await panel.findByRole("button", { name: "采纳候选" });
  expect(panel.getByText("核对了拼写")).toBeVisible();
  expect(panel.getByRole("textbox", { name: "询问词形与发音" })).toBeEnabled();
  expect(panel.queryByRole("button", { name: "返回对话" })).toBeNull();
  expect(onFill).not.toHaveBeenCalled();
});

it("板块工作台按本轮模型和范围预估并发送，回执关联同一请求，切词清空上下文", async () => {
  const estimate = vi.spyOn(lexiconStudio.scale, "estimate").mockResolvedValue({
    input_tokens: 330,
    sent_tokens: 330,
    compressed: false,
    window_tokens: 1048576,
    output_tokens: 8192,
    history_messages: 0,
    recent_messages: 0,
    excerpt_messages: 0,
    fixed_tokens: 330,
    image_tokens: 0
  });
  const chat = vi.fn<typeof lexiconStudio.chat>().mockResolvedValue("核对完毕");
  const { input, generate, changeEntry } = openFormChat(chat, false);
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek V4 Pro" })
  );
  const slider = screen.getByRole("slider", { name: /推理强度/ });
  fireEvent.keyDown(slider, { key: "ArrowRight" });
  fireEvent.keyDown(slider, { key: "Escape" });
  fireEvent.change(input(), { target: { value: "请核对原形" } });
  fireEvent.click(screen.getByRole("button", { name: "当前上下文" }));
  const budget = await screen.findByText(/330 \/ 1,048,576/);
  const dialog = within(budget.closest<HTMLElement>('[role="dialog"]')!);
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(dialog.getAllByRole("button", { name: "关闭" }).at(-1)!);
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("核对完毕");
  const { request_id, ...body } = chat.mock.calls[0]![0];
  expect(body).toMatchObject({
    model: "deepseek-v4-pro",
    reasoning_effort: "low",
    references: [
      expect.objectContaining({ text: expect.stringContaining("bank") })
    ],
    instructions: expect.stringContaining("词形")
  });
  expect(estimate.mock.calls[0]![0]).toMatchObject(body);
  const usage = await screen.findByRole("button", { name: /用量回执/ });
  await waitFor(() => expect(usage).toHaveTextContent("50 tokens"));
  expect(lexiconStudio.scale.receipt).toHaveBeenCalledWith(
    { request_id },
    expect.anything()
  );
  changeEntry();
  expect(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  ).toBeVisible();
  expect(screen.queryByText("核对完毕")).toBeNull();
});

it("板块工作台提炼和试生成只给预览，明确加入的规则才能进入词形候选", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValueOnce("保留快慢两种读音")
    .mockResolvedValueOnce("试写的音标");
  const { generate, onFill, input } = openFormChat(chat, false);
  fireEvent.click(screen.getByRole("button", { name: "技能" }));
  fireEvent.click(screen.getByRole("option", { name: "提炼规则" }));
  fireEvent.change(input(), { target: { value: "提取发音规则" } });
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("保留快慢两种读音");
  expect(chat.mock.calls[0]![0].mode).toBe("template");
  fireEvent.click(screen.getByRole("button", { name: "用作生成规则" }));
  fireEvent.change(input(), { target: { value: "/preview 仅核对发音" } });
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("试写的音标");
  expect(chat.mock.calls[1]![0]).toMatchObject({
    mode: "preview",
    requirements: expect.arrayContaining(["保留快慢两种读音"])
  });
  expect(generate).not.toHaveBeenCalled();
  expect(onFill).not.toHaveBeenCalled();
  await previewStudioReply();
  await screen.findByRole("button", { name: "采纳候选" });
  expect(generate.mock.calls[0]![1]).toMatchObject({
    sections: ["forms"],
    studio_instructions: expect.stringContaining("保留快慢两种读音")
  });
  expect(onFill).not.toHaveBeenCalled();
});

it("板块工作台识别提炼和试生成意图，避免同时付费生成正式候选", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValueOnce("简短的规则")
    .mockResolvedValueOnce("预览的读音");
  const { send, generate } = openFormChat(chat, false);
  send("请提炼发音规则");
  await screen.findByText("简短的规则");
  send("请试生成当前词形");
  await screen.findByText("预览的读音");
  expect(chat.mock.calls.map(([input]) => input.mode)).toEqual([
    "template",
    "preview"
  ]);
  expect(generate).not.toHaveBeenCalled();
});

it("板块工作台带图禁用 Pro 和预估，恢复 Flash 后图片只随对话发送", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValue("看到了图片");
  const { input, generate, changeEntry } = openFormChat(chat, false);
  const file = new File(
    [Uint8Array.from(atob("iVBORw0KGgo="), (c) => c.charCodeAt(0))],
    "ipa.png",
    { type: "image/png" }
  );
  fireEvent.paste(input(), { clipboardData: { files: [file] } });
  await screen.findByRole("button", { name: "预览图片 ipa.png" });
  fireEvent.change(input(), { target: { value: "核对截图" } });
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek Flash · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek V4 Pro" })
  );
  fireEvent.keyDown(screen.getByRole("slider"), { key: "Escape" });
  expect(screen.getByRole("button", { name: "当前上下文" })).toBeDisabled();
  fireEvent.keyDown(input(), { key: "Enter" });
  expect(input()).toHaveValue("核对截图");
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: /DeepSeek V4 Pro · 关闭/ })
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "DeepSeek Flash" })
  );
  fireEvent.keyDown(screen.getByRole("slider"), { key: "Escape" });
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("看到了图片");
  expect(chat.mock.calls[0]![0].images).toEqual([
    { name: "ipa.png", data_url: "data:image/png;base64,iVBORw0KGgo=" }
  ]);
  expect(generate).not.toHaveBeenCalled();
  changeEntry();
  expect(screen.queryByRole("button", { name: "预览图片 ipa.png" })).toBeNull();
});

it("板块工作台拒绝将额外的词义、例句或其他候选交给词形写入回调", async () => {
  const chat = vi.fn<typeof lexiconStudio.chat>().mockResolvedValue("已核对");
  const { send, onFill } = openFormChat(chat, false, undefined, {
    generate: async (_, input) => {
      const data = bankForms(input);
      data.proposals.definitions = [
        { sense: 0, english: "Other area", explanation: "不应写入" }
      ];
      data.proposals.translations = [{ example: 0, text: "不应写入" }];
      return data;
    }
  });
  send("也把释义一起改了");
  await screen.findByText("已核对");
  await previewStudioReply();
  fireEvent.click(await screen.findByRole("button", { name: "采纳候选" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  expect(onFill).toHaveBeenCalledOnce();
  const [accepted, binding] = onFill.mock.calls[0]!;
  expect(binding.section).toBe("forms");
  expect(accepted.proposals.forms).toHaveLength(1);
  expect(accepted.proposals.definitions).toEqual([]);
  expect(accepted.proposals.translations).toEqual([]);
});

it("词形对话保留上下文，只用最后确认的问答生成改动，预览后才能写入", async () => {
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValueOnce("英美读音一致。")
    .mockResolvedValueOnce("名词复数为 banks。");
  const { generate, onFill, input, send } = openFormChat(chat);
  expect(chat).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  fireEvent.change(input(), { target: { value: "英美读音呢？" } });
  fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
  fireEvent.keyDown(input(), { key: "Enter", keyCode: 229 });
  fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
  expect(chat).not.toHaveBeenCalled();
  fireEvent.keyDown(input(), { key: "Enter" });
  await screen.findByText("英美读音一致。");
  send("复数呢？");
  await screen.findByText("名词复数为 banks。");
  expect(chat.mock.calls[1]?.[0]).toMatchObject({
    mode: "chat",
    question: "复数呢？",
    history: [
      { role: "user", content: "英美读音呢？" },
      { role: "assistant", content: "英美读音一致。" }
    ],
    references: [
      expect.objectContaining({ text: expect.stringContaining("bank") })
    ],
    instructions: expect.stringContaining("词形")
  });
  expect(generate).not.toHaveBeenCalled();
  await previewStudioReply();
  await screen.findByRole("button", { name: "采纳候选" });
  expect(generate).toHaveBeenCalledOnce();
  expect(generate.mock.calls[0]?.[1]).toMatchObject({
    headword: "bank",
    sections: ["forms"],
    studio_instructions: "复数呢？\n\n名词复数为 banks。"
  });
  expect(screen.getByText("英美读音一致。")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "采纳候选" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  expect(onFill).toHaveBeenCalledOnce();
});

it("词形对话停止和失败不采纳半截回答，切换词条丢弃迟到结果", async () => {
  const first = deferred<string>();
  const last = deferred<string>();
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockImplementationOnce(async (_input, delta) => {
      delta("半截回复");
      return first.promise;
    })
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(last.promise)
    .mockResolvedValueOnce("新的回复");
  const { send, changeEntry, generate } = openFormChat(chat);
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  send("这是什么词形？");
  await screen.findByText("半截回复");
  expect(screen.queryByRole("button", { name: "预览改动" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
  expect(chat.mock.calls[0]?.[2]?.aborted).toBe(true);
  await act(async () => first.resolve("旧答案"));
  expect(screen.queryByRole("button", { name: "预览改动" })).toBeNull();
  send("复数呢？");
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: "重试" })).toHaveLength(2)
  );
  const failed = within(screen.getAllByRole("article").at(-1)!);
  fireEvent.click(failed.getByRole("button", { name: "重试" }));
  expect(chat.mock.calls[1]?.[0].history).toEqual([]);
  await waitFor(() => expect(chat).toHaveBeenCalledTimes(3));
  expect(chat.mock.calls[2]?.[0].question).toBe("复数呢？");
  changeEntry();
  expect(chat.mock.calls[2]?.[2]?.aborted).toBe(true);
  await act(async () => last.resolve("迟到的答案"));
  expect(screen.queryByText("迟到的答案")).toBeNull();
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  send("过去式呢？");
  await screen.findByText("新的回复");
  expect(chat.mock.calls[3]?.[0].history).toEqual([]);
  expect(JSON.stringify(chat.mock.calls[3]?.[0])).not.toContain("bank");
  expect(generate).not.toHaveBeenCalled();
});

it("词形对话在未启用候选回查时仍先聊天、显式生成并预览，关闭清除本次对话", async () => {
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValue("本次回答");
  const { generate, onFill, send } = openFormChat(chat, false);
  send("原形拼写");
  await screen.findByText("本次回答");
  expect(generate).not.toHaveBeenCalled();
  await previewStudioReply();
  fireEvent.click(await screen.findByRole("button", { name: "采纳候选" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "返回核对" }));
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  fireEvent.click(screen.getByRole("button", { name: "AI 生成词形与发音" }));
  expect(screen.queryByText("本次回答")).toBeNull();
  expect(generate).toHaveBeenCalledOnce();
});

it("长回复需精简后才能生成，手改候选后可继续讨论但不允许新回复覆盖编辑", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValueOnce("词".repeat(4000))
    .mockResolvedValueOnce("只检查名词原形")
    .mockResolvedValueOnce("再次核对");
  const { send, generate } = openFormChat(chat, false);
  send("分析名词");
  await screen.findByText(/内容超过 4000 字/);
  expect(screen.queryByRole("button", { name: "预览改动" })).toBeNull();
  send("请精简");
  await previewStudioReply();
  fireEvent.click(await screen.findByRole("button", { name: "编辑原形" }));
  fireEvent.change(screen.getByLabelText("美式词典音标"), {
    target: { value: "/bɛŋk/" }
  });
  fireEvent.click(screen.getByRole("button", { name: "应用到候选" }));
  send("现在的美式音标是什么？");
  await screen.findByText("再次核对");
  expect(screen.getByRole("button", { name: "预览改动" })).toBeDisabled();
  expect(chat.mock.calls[2]?.[0].references[0]?.text).toContain("/bɛŋk/");
  expect(
    screen.getByRole("button", { name: "询问原形美式音标" })
  ).toHaveTextContent("bɛŋk");
  expect(generate).toHaveBeenCalledOnce();
});

it("词形对话保护尚未发送的逐条问题，清空问题后允许采纳", async () => {
  const { send } = openFormChat(vi.fn().mockResolvedValue("原形建议"));
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  send("请核对");
  await previewStudioReply();
  fireEvent.click(await screen.findByRole("button", { name: "询问原形" }));
  const question = screen.getByRole("textbox", { name: "向 AI 提问" });
  fireEvent.change(question, { target: { value: "请核对重音" } });
  const accept = screen.getByRole("button", { name: "采纳候选" });
  expect(accept).toBeDisabled();
  expect(screen.getByText(/候选中有未发送/)).toBeVisible();
  fireEvent.change(question, { target: { value: "" } });
  expect(accept).toBeEnabled();
});

it("上次候选回查失败可重试，不触发额外对话或生成", async () => {
  const lookup = vi
    .fn(async () => ({ candidate: null }))
    .mockRejectedValueOnce(new Error("network"));
  const chat = vi.fn();
  const { generate } = openFormChat(chat, true, lookup);
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  await waitFor(() => expect(lookup).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
  expect(chat).not.toHaveBeenCalled();
  expect(generate).not.toHaveBeenCalled();
});

const oxfordBank = {
  source: "Oxford Learner’s Dictionaries",
  status: "found",
  locator: "https://www.oxfordlearnersdictionaries.com/definition/english/bank",
  excerpt: "bank · 名词 · 英 [bæŋk] 美 [bæŋk] · 复数 banks"
};
function bankForms(input: NextAgentInput) {
  const data = result(input);
  data.steps = [{ section: "forms", state: "completed", error: "" }];
  data.proposals.definitions = [];
  data.sources = [
    oxfordBank,
    {
      ...oxfordBank,
      source: "Cambridge Dictionary",
      status: "unavailable",
      excerpt: "untrusted"
    }
  ];
  data.proposals.forms = [
    {
      pos: "noun",
      forms: ["base", "plural"].map((form_type) => {
        const value =
          form_type === "base"
            ? { spelling: "bank", dict_phonetic: "bæŋk" }
            : { spelling: "banks", dict_phonetic: "bæŋks" };
        return { form_type, is_regular: true, uk: value, us: value };
      })
    }
  ];
  return data;
}

it("词形改动内联展示，逐条追问后继续讨论，预览只写入已采纳的版本", async () => {
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValueOnce("牛津给出了名词原形。")
    .mockResolvedValueOnce("已对照最新候选。");
  const generate = vi.fn(async (_: string, input: NextAgentInput) =>
    bankForms(input)
  );
  const ask = vi.fn<import("@tsz/api-client").AskFormCandidate>(
    async (_, input) => ({
      request_id: input.request_id,
      candidate_revision: input.candidate_revision,
      answer: "单独修改复数美音",
      result_type: "proposal",
      sources: [oxfordBank],
      changes: [
        {
          field: "dict_phonetic",
          dialect: "us",
          before: "bæŋks",
          after: "bɛŋks"
        }
      ]
    })
  );
  let available = false;
  const { send, onFill } = openFormChat(chat, true, undefined, {
    generate,
    askFormCandidate: ask,
    lookup: async (_, input) => ({
      candidate: available
        ? {
            source_run_id: "original-source",
            generated_at: "2026-12-13T00:00:00Z",
            result: bankForms(input)
          }
        : null
    })
  });
  expect(generate).not.toHaveBeenCalled();
  expect(chat).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  available = true;
  send("核对名词原形和复数");
  await screen.findByText("牛津给出了名词原形。");
  expect(generate).not.toHaveBeenCalled();
  await previewStudioReply();
  const dialog = within(screen.getByRole("dialog"));
  await dialog.findByRole("table", { name: "生成词形" });
  expect(generate).toHaveBeenCalledOnce();
  expect(generate.mock.calls[0]?.[1].studio_instructions).toContain(
    "核对名词原形和复数"
  );
  expect(dialog.getByRole("table", { name: "生成词形" })).toHaveTextContent(
    "banks"
  );
  fireEvent.click(dialog.getByRole("button", { name: "询问复数美式音标" }));
  const field = dialog.getByRole("textbox", { name: "向 AI 提问" });
  fireEvent.change(field, { target: { value: "仅修改这里" } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.click(await dialog.findByRole("button", { name: "采纳修改" }));
  expect(ask.mock.calls[0]?.[1].target).toEqual({
    pos: "noun",
    form_type: "plural",
    dialect: "us",
    field: "dict_phonetic"
  });
  expect(ask.mock.calls[0]?.[1].source_run_id).toBe("original-source");
  expect(dialog.getByRole("status")).toHaveTextContent("已调整 1 条");
  send("请检查刚才的修改");
  await screen.findByText("已对照最新候选。");
  expect(chat.mock.calls[1]?.[0].references[0]?.text).toContain("bɛŋks");
  expect(chat.mock.calls[1]?.[0].references[1]).toEqual({
    name: oxfordBank.source,
    text: oxfordBank.excerpt
  });
  expect(generate).toHaveBeenCalledOnce();
  fireEvent.click(dialog.getByRole("button", { name: "采纳候选" }));
  expect(onFill).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认写入草稿" }));
  expect(onFill).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      proposals: expect.objectContaining({
        forms: [
          {
            pos: "noun",
            forms: [
              expect.objectContaining({
                us: { spelling: "bank", dict_phonetic: "bæŋk" }
              }),
              expect.objectContaining({
                uk: { spelling: "banks", dict_phonetic: "bæŋks" },
                us: { spelling: "banks", dict_phonetic: "bɛŋks" }
              })
            ]
          }
        ]
      })
    }),
    expect.anything(),
    [],
    "original-source",
    expect.any(Set)
  );
});

it("仅聊天时主动查词典，找不到首选时改查其他来源，追问复用，切换词条后清除", async () => {
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValueOnce("首答")
    .mockResolvedValueOnce("续答");
  const refreshReference = vi.fn<
    NonNullable<ComponentProps<typeof GenerationPanel>["refreshReference"]>
  >(async (_, input) => ({
    ...oxfordBank,
    source: input.source,
    status: input.source === oxfordBank.source ? "unavailable" : "found"
  }));
  const { send, generate, changeEntry } = openFormChat(chat, true, undefined, {
    refreshReference
  });
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  send("查发音");
  await screen.findByText("首答");
  expect(refreshReference).toHaveBeenCalledTimes(2);
  expect(refreshReference.mock.calls[0]?.[1]).toMatchObject({
    headword: "bank",
    base_revision: 1,
    source: oxfordBank.source
  });
  expect(chat.mock.calls[0]?.[0].references[1]).toEqual({
    name: "Cambridge Dictionary",
    text: oxfordBank.excerpt
  });
  send("再解释一下");
  await screen.findByText("续答");
  expect(refreshReference).toHaveBeenCalledTimes(2);
  expect(generate).not.toHaveBeenCalled();
  changeEntry();
  expect(screen.queryByRole("link", { name: /剑桥/ })).toBeNull();
});

it("停止改动预览后丢弃迟到结果，原回复和编辑器保持不变", async () => {
  const chat = vi.fn().mockResolvedValue("待核对的答复");
  const work = deferred<void>();
  const generate = vi.fn(
    async (_: string, input: NextAgentInput, _signal?: AbortSignal) => {
      await work.promise;
      return bankForms(input);
    }
  );
  const lookup = vi.fn<
    NonNullable<ComponentProps<typeof GenerationPanel>["lookup"]>
  >(async (_, request) => ({
    candidate: {
      result: bankForms(request),
      source_run_id: "previous-run",
      generated_at: "2026-12-13T00:00:00Z"
    }
  }));
  const { send, onFill } = openFormChat(chat, true, undefined, {
    generate,
    lookup
  });
  await waitFor(() => expect(lookup).toHaveBeenCalledOnce());
  send("核对发音");
  await previewStudioReply();
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "停止生成" }));
  expect(generate.mock.calls[0]?.[2]?.aborted).toBe(true);
  await act(async () => work.resolve());
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  expect(screen.getByText("待核对的答复")).toBeVisible();
  expect(chat).toHaveBeenCalledOnce();
  expect(onFill).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "采纳候选" })).toBeNull();
});

it("回查完成前不抢先付费生成，命中后直接基于上次的候选和来源回答", async () => {
  const pending = deferred<void>();
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValue("已有候选");
  const { input, generate } = openFormChat(chat, true, undefined, {
    lookup: async (_, request) => {
      await pending.promise;
      return {
        candidate: {
          result: bankForms(request),
          source_run_id: "old",
          generated_at: "2026-12-13T00:00:00Z"
        }
      };
    }
  });
  fireEvent.change(input(), { target: { value: "复数怎么读" } });
  const send = screen.getByRole("button", { name: "发送" });
  expect(send).toBeDisabled();
  fireEvent.keyDown(input(), { key: "Enter" });
  await act(async () => pending.resolve());
  await waitFor(() => expect(send).toBeEnabled());
  expect(screen.queryByRole("button", { name: "采纳候选" })).toBeNull();
  fireEvent.click(send);
  await screen.findByText("已有候选");
  expect(generate).not.toHaveBeenCalled();
  expect(chat.mock.calls[0]?.[0].references[1]?.text).toBe(oxfordBank.excerpt);
});

it("重新生成后继续追问只引用当前候选的词典资料", async () => {
  const chat = vi
    .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
    .mockResolvedValueOnce("旧候选")
    .mockResolvedValueOnce("重新核对")
    .mockResolvedValueOnce("新候选");
  let run = 0;
  const { send } = openFormChat(chat, true, undefined, {
    generate: async (_, input) => {
      const result = bankForms(input);
      if (run++)
        result.sources = [
          {
            ...oxfordBank,
            source: "Cambridge Dictionary",
            excerpt: "更新后的词典资料"
          }
        ];
      return result;
    }
  });
  await waitFor(() =>
    expect(screen.queryByText(/正在查询上次候选/)).toBeNull()
  );
  send("查词典");
  await screen.findByText("旧候选");
  await previewStudioReply();
  await screen.findByRole("button", { name: "采纳候选" });
  send("请重新核对");
  await screen.findByText("重新核对");
  await previewStudioReply();
  await screen.findByRole("button", { name: "采纳候选" });
  send("对比最新读音");
  await screen.findByText("新候选");
  expect(chat.mock.calls[2]?.[0].references[1]?.text).toBe("更新后的词典资料");
});

it("预览为空时允许补充要求，拿到词形后供后续追问引用", async () => {
  const chat = vi.fn<typeof lexiconStudio.chat>(
    async ({ question }) => "回复：" + question
  );
  const generate = vi.fn(async (_: string, input: NextAgentInput) => {
    const data = bankForms(input);
    if (!input.studio_instructions?.includes("生成名词原形和复数"))
      data.proposals.forms = [];
    return data;
  });
  const { send, onFill } = openFormChat(chat, false, undefined, { generate });
  send("核对拼写");
  await previewStudioReply();
  await waitFor(() => expect(generate).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "预览改动" })).toBeEnabled()
  );
  send("生成名词原形和复数");
  await screen.findByText("回复：生成名词原形和复数");
  await previewStudioReply();
  await screen.findByRole("table", { name: "生成词形" });
  send("解释复数的发音");
  await screen.findByText("回复：解释复数的发音");
  expect(chat.mock.calls[2]?.[0].references[0]?.text).toContain("bæŋks");
  expect(generate).toHaveBeenCalledTimes(2);
  expect(onFill).not.toHaveBeenCalled();
});

it("预览改动中断后重试原回复，沿用同一批次且不重新发送对话", async () => {
  const chat = vi
    .fn<typeof lexiconStudio.chat>()
    .mockResolvedValue("已恢复候选");
  const generate = vi
    .fn(async (_: string, input: NextAgentInput) => bankForms(input))
    .mockRejectedValueOnce(new Error("连接中断"));
  const { send } = openFormChat(chat, false, undefined, { generate });
  send("恢复原形和复数");
  await previewStudioReply();
  await screen.findByText("连接中断");
  await previewStudioReply();
  await screen.findByRole("button", { name: "采纳候选" });
  expect(generate).toHaveBeenCalledTimes(2);
  expect(generate.mock.calls[1]?.[1]).toEqual(generate.mock.calls[0]?.[1]);
  expect(chat).toHaveBeenCalledOnce();
});
it.each([429, 503])(
  "仅聊天遇到词典服务 %i 后重试，取得资料前不发送模型请求",
  async (code) => {
    const chat = vi
      .fn<typeof import("@/lib/auth").lexiconStudio.chat>()
      .mockResolvedValue("核对完成");
    let online = false;
    const refreshReference = vi.fn<
      NonNullable<ComponentProps<typeof GenerationPanel>["refreshReference"]>
    >(async () => {
      if (!online) throw new HttpError(code, "查词典失败", []);
      return oxfordBank;
    });
    const { send } = openFormChat(chat, false, undefined, { refreshReference });
    send("查词典核对名词");
    const retry = await screen.findByRole("button", { name: "重试" });
    expect(chat).not.toHaveBeenCalled();
    online = true;
    fireEvent.click(retry);
    await screen.findByText("核对完成");
    expect(chat.mock.calls[0]?.[0].references[1]).toEqual({
      name: oxfordBank.source,
      text: oxfordBank.excerpt
    });
  }
);
