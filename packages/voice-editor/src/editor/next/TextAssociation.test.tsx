import {
  fireEvent,
  render as renderUI,
  screen,
  waitFor
} from "@testing-library/react";

import { useState, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import type { GrammarFormLinkV3, RichTextV2, TextLinkV3 } from "@tsz/types";
import type { AssociationPickerProps } from "@nyaapet/tsz-frontend-core/voice/types";
import { VoiceEditor } from "./VoiceEditor";

function render(ui: ReactElement) {
  return renderUI(<>{ui}</>);
}

const target: TextLinkV3 = {
  id: "link",
  source_segments: [],
  target_word_id: "word",
  target_publication_id: "pub",
  target_pos_id: "pos",
  target_base_form_id: "base",
  target_form_id: "form",
  target_variant_id: "variant",
  target_meaning_id: "meaning"
};

describe("正文关联编辑器", () => {
  it("替换语法工具，关联与正文共同平移、清除和撤销", async () => {
    const observe = vi.fn();
    function Host() {
      const [value, setValue] = useState<RichTextV2>({
        version: 2,
        text: "mother helps mother",
        annotations: []
      });
      const [links, setLinks] = useState<TextLinkV3[]>([]);
      return (
        <VoiceEditor
          value={value}
          textLinks={links}
          mode="association"
          contextLabel="释义正文"
          renderAssociationPicker={({ segments, onSelect }) => (
            <button
              onClick={() => onSelect({ ...target, source_segments: segments })}
            >
              选择词义
            </button>
          )}
          onChange={(next, nextLinks) => {
            observe(next, nextLinks);
            setValue(next);
            setLinks(nextLinks ?? []);
          }}
        />
      );
    }
    render(<Host />);
    expect(screen.queryByRole("button", { name: /^语法结构/ })).toBeNull();
    expect(observe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("关联单词"));
    fireEvent.mouseDown(screen.getByLabelText("关联 mother（1）"), {
      button: 0
    });
    fireEvent.click(await screen.findByText("选择词义"));
    await waitFor(() =>
      expect(observe.mock.lastCall?.[1]?.[0]?.source_segments).toEqual([
        { start: 0, end: 6, surface: "mother" }
      ])
    );
    fireEvent.click(screen.getByLabelText("编辑文本"));
    fireEvent.change(screen.getByLabelText("释义正文"), {
      target: { value: "dear mother helps mother" }
    });
    await waitFor(() =>
      expect(observe.mock.lastCall?.[1]?.[0]?.source_segments[0].start).toBe(5)
    );
    fireEvent.click(screen.getByLabelText("上一步"));
    await waitFor(() =>
      expect(observe.mock.lastCall?.[0]?.text).toBe("mother helps mother")
    );
    fireEvent.change(screen.getByLabelText("释义正文"), {
      target: { value: "father helps mother" }
    });
    expect(observe.mock.lastCall?.[1]).toHaveLength(1);
    fireEvent.click(screen.getByText("确认修改"));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
    expect(screen.getByText(/被修改词段的关联已移除/)).toBeVisible();
    fireEvent.click(screen.getByLabelText("上一步"));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toHaveLength(1));
  });
});

it("已关联词形的待确认选择阻止外层完成，取消只关闭候选并保留关联", async () => {
  const observe = vi.fn();
  const original = {
    ...target,
    source_segments: [{ start: 0, end: 3, surface: "job" }]
  };
  function Host() {
    const [pending, setPending] = useState(false);
    return (
      <>
        <button disabled={pending}>完成标注</button>
        <VoiceEditor
          mode="grammar"
          value={{ version: 2, text: "job", annotations: [] }}
          textLinks={[original]}
          onChange={observe}
          onAssociationPendingChange={setPending}
          renderAssociationPicker={({ onCancel, onPendingChange }) => (
            <>
              <button onClick={() => onPendingChange?.(true)}>
                暂选新词形
              </button>
              <button onClick={onCancel}>取消候选</button>
            </>
          )}
        />
      </>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByLabelText("关联单词"));
  fireEvent.mouseDown(screen.getByLabelText("关联 job（1）"), { button: 0 });
  fireEvent.click(
    await screen.findByText("暂选新词形", { selector: "button" })
  );
  expect(screen.getByText("完成标注", { selector: "button" })).toBeDisabled();
  fireEvent.click(screen.getByText("取消候选", { selector: "button" }));
  expect(
    screen.queryByRole("button", { name: "暂选新词形" })
  ).not.toBeInTheDocument();
  expect(screen.getByText("完成标注", { selector: "button" })).toBeEnabled();
  expect(observe).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByLabelText("关联 job（1）"), { button: 0 });
  await waitFor(() =>
    expect(screen.getByText("暂选新词形", { selector: "button" })).toBeVisible()
  );
});

it("语法结构保留标注工具，以完整单词关联词形并支持撤销", async () => {
  const observe = vi.fn();
  const formTarget: Pick<TextLinkV3, "id" | "source_segments"> = {
    id: "form-link",
    source_segments: []
  };
  render(
    <VoiceEditor<typeof formTarget>
      mode="grammar"
      value={{ version: 2, text: "a job", annotations: [] }}
      textLinks={[]}
      renderAssociationPicker={({ segments, onSelect }) => (
        <button
          onClick={() => onSelect({ ...formTarget, source_segments: segments })}
        >
          选择词形
        </button>
      )}
      onChange={observe}
    />
  );
  expect(screen.getByRole("button", { name: /^语法结构/ })).toBeVisible();
  expect(document.querySelector(".tsz-ve-primary-tools")).toContainElement(
    screen.getByRole("button", { name: "关联单词" })
  );
  expect(screen.queryByRole("button", { name: "关联短语" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 job（2）"), { button: 0 });
  fireEvent.click(await screen.findByText("选择词形"));
  await waitFor(() =>
    expect(observe.mock.lastCall?.[1]).toEqual([
      {
        id: "form-link",
        source_segments: [{ start: 2, end: 5, surface: "job" }]
      }
    ])
  );
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
});

it("清除语法词形关联后候选保持打开，可直接改选并撤销恢复", async () => {
  const original: GrammarFormLinkV3 = {
    id: "original-job",
    source_segments: [{ start: 2, end: 5, surface: "job" }],
    target_word_id: "job-word",
    target_publication_id: "job-publication",
    target_pos_id: "noun",
    target_form_id: "base",
    target_variant_id: "uk",
    target_dialect: "uk"
  };
  const other = {
    ...original,
    id: "other-job",
    source_segments: [{ start: 12, end: 15, surface: "job" }]
  };
  const value: RichTextV2 = {
    version: 2,
    text: "a job and a job",
    annotations: [{ type: "pause", at: 1, duration_ms: 500 }]
  };
  const observe = vi.fn();
  function Host() {
    const [content, setContent] = useState(value);
    const [links, setLinks] = useState([original, other]);
    const [pending, setPending] = useState(false);
    return (
      <>
        <button disabled={pending}>完成标注</button>
        <VoiceEditor<GrammarFormLinkV3>
          mode="grammar"
          value={content}
          textLinks={links}
          onAssociationPendingChange={setPending}
          renderAssociationPicker={({ selected, segments, onSelect }) =>
            selected ? (
              <button onClick={() => onSelect(undefined)}>清除词形关联</button>
            ) : (
              <button
                onClick={() =>
                  onSelect({
                    ...original,
                    id: "new-job",
                    source_segments: segments,
                    target_variant_id: "us",
                    target_dialect: "us"
                  })
                }
              >
                选择美式词形
              </button>
            )
          }
          onChange={(next, nextLinks) => {
            observe(next, nextLinks);
            setContent(next);
            setLinks(nextLinks ?? []);
          }}
        />
      </>
    );
  }
  render(<Host />);
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 job（2）"), { button: 0 });
  fireEvent.click(await screen.findByText("清除词形关联"));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([other]));
  const choose = await screen.findByRole("button", {
    name: "选择美式词形"
  });
  await waitFor(() =>
    expect(choose.closest("[data-admin-floating]")).toBeVisible()
  );
  expect(screen.getByRole("button", { name: "完成标注" })).toBeEnabled();
  fireEvent.click(choose);
  const replacement = {
    ...original,
    id: "new-job",
    target_variant_id: "us",
    target_dialect: "us"
  };
  await waitFor(() =>
    expect(observe.mock.lastCall).toEqual([value, [other, replacement]])
  );
  await waitFor(() => expect(choose).not.toBeVisible());
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([other]));
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  await waitFor(() =>
    expect(observe.mock.lastCall).toEqual([value, [original, other]])
  );
});

it.each(["grammar", "association"] as const)(
  "%s 模式可锁定正文而继续标注，Esc 不会重新允许改字",
  async (mode) => {
    const observe = vi.fn();
    render(
      <VoiceEditor
        mode={mode}
        textReadOnly
        contextLabel="只做标注的正文"
        value={{ version: 2, text: "hello there", annotations: [] }}
        onChange={observe}
      />
    );
    const input = screen.getByLabelText("只做标注的正文");
    expect(
      screen.queryByRole("button", { name: "编辑文本" })
    ).not.toBeInTheDocument();
    expect(input).toHaveAttribute("readonly");
    fireEvent.change(input, { target: { value: "不可写入" } });
    expect(observe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "停顿" }));
    fireEvent.click(screen.getByLabelText("停顿 0.5 秒"));
    fireEvent.mouseDown(screen.getByLabelText("第 1 处词缝"), { button: 0 });
    await waitFor(() =>
      expect(observe.mock.lastCall?.[0]).toMatchObject({
        text: "hello there",
        annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
      })
    );
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("readonly");
    fireEvent.change(input, { target: { value: "仍然不可写入" } });
    expect(observe.mock.lastCall?.[0].text).toBe("hello there");
    fireEvent.click(screen.getByRole("button", { name: "上一步" }));
    await waitFor(() =>
      expect(observe.mock.lastCall?.[0].annotations).toEqual([])
    );
    expect(input).toHaveValue("hello there");
  }
);

it("关联短语先多选词，再确认打开候选，保留非连续词段", async () => {
  const observe = vi.fn();
  const picker = vi.fn(({ segments, onSelect }: AssociationPickerProps) => (
    <button onClick={() => onSelect({ ...target, source_segments: segments })}>
      选择词义
    </button>
  ));
  render(
    <VoiceEditor
      mode="association"
      value={{
        version: 2,
        text: "Mother loved to dress me up.",
        annotations: []
      }}
      renderAssociationPicker={picker}
      onChange={observe}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联短语" }));
  const choose = await screen.findByRole("button", { name: "选择关联短语" });
  await waitFor(() =>
    expect(choose.closest("[data-admin-floating]")).toBeVisible()
  );
  expect(choose).toBeDisabled();
  fireEvent.mouseDown(screen.getByLabelText("关联 dress（4）"), { button: 0 });
  fireEvent.click(screen.getByLabelText("关联 dress（4）"));
  expect(choose).toBeVisible();
  expect(choose).toBeDisabled();
  expect(picker).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByLabelText("关联 up.（6）"), { button: 0 });
  expect(choose).toBeEnabled();
  expect(picker).not.toHaveBeenCalled();
  expect(observe).not.toHaveBeenCalled();
  fireEvent.click(choose);
  await waitFor(() => expect(choose).not.toBeVisible());
  const selected = [
    { start: 16, end: 21, surface: "dress" },
    { start: 25, end: 27, surface: "up" }
  ];
  expect(picker.mock.lastCall?.[0]).toMatchObject({
    kind: "phrase",
    segments: selected
  });
  fireEvent.click(await screen.findByText("选择词义"));
  await waitFor(() =>
    expect(observe.mock.lastCall?.[1]?.[0]?.source_segments).toEqual(selected)
  );
});

it("短语选词可逐个取消，换到关联单词后始终只选一个词", async () => {
  const picker = vi.fn((_props: AssociationPickerProps) => <div>候选列表</div>);
  render(
    <VoiceEditor
      mode="association"
      value={{ version: 2, text: "give it up", annotations: [] }}
      renderAssociationPicker={picker}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联短语" }));
  const word = (label: string, modifiers = {}) =>
    fireEvent.mouseDown(screen.getByLabelText(label), {
      button: 0,
      ...modifiers
    });
  word("关联 give（1）");
  word("关联 up（3）");
  word("关联 give（1）");
  expect(screen.getByRole("button", { name: "选择关联短语" })).toBeDisabled();
  expect(picker).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "选择关联短语" })
    ).not.toBeInTheDocument()
  );
  word("关联 give（1）");
  expect(picker.mock.lastCall?.[0]).toMatchObject({
    kind: "word",
    segments: [{ start: 0, end: 4, surface: "give" }]
  });
  word("关联 up（3）", { ctrlKey: true });
  expect(picker.mock.lastCall?.[0]).toMatchObject({
    kind: "word",
    segments: [{ start: 8, end: 10, surface: "up" }]
  });
});

it("短语不能跨段选词", async () => {
  const picker = vi.fn((_props: AssociationPickerProps) => <div>候选列表</div>);
  render(
    <VoiceEditor
      mode="association"
      value={{ version: 2, text: "give\nup", annotations: [] }}
      renderAssociationPicker={picker}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联短语" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 give（1）"), { button: 0 });
  fireEvent.mouseDown(screen.getByLabelText("关联 up（2）"), { button: 0 });
  expect(screen.getByText("请选择同一段落内的词语。")).toBeVisible();
  expect(
    await screen.findByRole("button", { name: "选择关联短语" })
  ).toBeDisabled();
  expect(picker).not.toHaveBeenCalled();
});

it.each(["word", "phrase"] as const)(
  "已有 %s 关联不能被另一种关联覆盖，清除后才可重新关联",
  async (existingKind) => {
    const original: TextLinkV3 = {
      ...target,
      source_segments:
        existingKind === "word"
          ? [{ start: 0, end: 4, surface: "give" }]
          : [
              { start: 0, end: 4, surface: "give" },
              { start: 8, end: 10, surface: "up" }
            ]
    };
    const other: TextLinkV3 = {
      ...target,
      id: "other",
      source_segments: [{ start: 11, end: 15, surface: "give" }]
    };
    const observe = vi.fn();
    const picker = vi.fn(
      ({ selected, onSelect, segments }: AssociationPickerProps) => (
        <>
          <div>{selected ? "已有关联" : "新关联候选"}</div>
          <button
            onClick={() =>
              onSelect({ ...target, id: "new", source_segments: segments })
            }
          >
            提交新关联
          </button>
          {selected && (
            <button onClick={() => onSelect(undefined)}>清除原关联</button>
          )}
        </>
      )
    );
    render(
      <VoiceEditor
        mode="association"
        value={{ version: 2, text: "give it up give", annotations: [] }}
        textLinks={[original, other]}
        renderAssociationPicker={picker}
        onChange={observe}
      />
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: existingKind === "word" ? "关联短语" : "关联单词"
      })
    );
    fireEvent.mouseDown(screen.getByLabelText("关联 give（1）"), { button: 0 });
    await screen.findByText("已有关联");
    expect(picker.mock.lastCall?.[0]).toMatchObject({
      selected: original,
      segments: original.source_segments
    });
    fireEvent.click(screen.getByText("提交新关联"));
    expect(observe).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByLabelText("关联 give（1）"), { button: 0 });
    fireEvent.click(await screen.findByText("清除原关联"));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([other]));
    fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
    fireEvent.mouseDown(screen.getByLabelText("关联 give（1）"), { button: 0 });
    await screen.findByText("新关联候选");
    fireEvent.click(screen.getByText("提交新关联"));
    await waitFor(() =>
      expect(observe.mock.lastCall?.[1]).toEqual([
        other,
        {
          ...target,
          id: "new",
          source_segments: [{ start: 0, end: 4, surface: "give" }]
        }
      ])
    );
  }
);

it("例句的关联恢复跟随撤销重做，主动清除后不再自动恢复", async () => {
  const original = {
    ...target,
    source_segments: [{ start: 0, end: 7, surface: "make up" }]
  };
  const observe = vi.fn();
  function Host() {
    const [value, setValue] = useState<RichTextV2>({
      version: 2,
      text: "make up",
      annotations: []
    });
    const [links, setLinks] = useState([original]);
    return (
      <VoiceEditor
        mode="association"
        restoreTextLinksOnCorrection
        value={value}
        textLinks={links}
        contextLabel="例句正文"
        renderAssociationPicker={({ onSelect }) => (
          <button onClick={() => onSelect(undefined)}>清除原关联</button>
        )}
        onChange={(next, nextLinks) => {
          observe(next, nextLinks);
          setValue(next);
          setLinks(nextLinks ?? []);
        }}
      />
    );
  }
  render(<Host />);
  const input = screen.getByLabelText("例句正文");
  fireEvent.change(input, { target: { value: "makke up" } });
  expect(observe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([original]));
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
  expect(screen.getByText(/部分关联暂时失效/)).toBeVisible();
  fireEvent.change(input, { target: { value: "make up" } });
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([original]));
  expect(screen.queryByText(/部分关联暂时失效/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "关联短语" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 make（1）"), { button: 0 });
  fireEvent.click(await screen.findByText("清除原关联"));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
  fireEvent.click(screen.getByRole("button", { name: "编辑文本" }));
  fireEvent.change(input, { target: { value: "makke up" } });
  fireEvent.change(input, { target: { value: "make up" } });
  await waitFor(() => expect(observe.mock.lastCall?.[0]?.text).toBe("make up"));
  expect(observe.mock.lastCall?.[1]).toEqual([]);
});

it.each([
  {
    name: "单词",
    text: "for a job",
    changed: "to a job",
    segments: [{ start: 0, end: 3, surface: "for" }]
  },
  {
    name: "连续短语",
    text: "look for a job",
    changed: "look at a job",
    segments: [{ start: 0, end: 8, surface: "look for" }]
  },
  {
    name: "非连续短语",
    text: "look it up",
    changed: "take it up",
    segments: [
      { start: 0, end: 4, surface: "look" },
      { start: 8, end: 10, surface: "up" }
    ]
  }
])(
  "$name 修改、连续输入、撤销和重做都同步关联与提示",
  async ({ text, changed, segments }) => {
    const original = { ...target, source_segments: segments };
    const observe = vi.fn();
    function Host() {
      const [value, setValue] = useState<RichTextV2>({
        version: 2,
        text,
        annotations: []
      });
      const [links, setLinks] = useState([original]);
      return (
        <VoiceEditor
          mode="association"
          restoreTextLinksOnCorrection
          value={value}
          textLinks={links}
          contextLabel="例句正文"
          onChange={(next, nextLinks) => {
            observe(next, nextLinks);
            setValue(next);
            setLinks(nextLinks ?? []);
          }}
        />
      );
    }
    render(<Host />);
    const input = screen.getByLabelText("例句正文");
    fireEvent.change(input, { target: { value: changed } });
    expect(observe).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
    expect(screen.getByText(/部分关联暂时失效/)).toBeVisible();
    fireEvent.change(input, { target: { value: `${changed}!` } });
    expect(screen.getByText(/部分关联暂时失效/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "上一步" }));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([original]));
    expect(screen.queryByText(/部分关联暂时失效/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([]));
    expect(screen.getByText(/部分关联暂时失效/)).toBeVisible();
    fireEvent.change(input, { target: { value: text } });
    await waitFor(() => expect(observe.mock.lastCall?.[1]).toEqual([original]));
    expect(screen.queryByText(/部分关联暂时失效/)).toBeNull();
  }
);

it("仅关联模式可改关联，正文和音频工具不可用", async () => {
  const observe = vi.fn();
  const value = { version: 2 as const, text: "hello world", annotations: [] };
  render(
    <VoiceEditor<TextLinkV3>
      mode="association"
      value={value}
      textLinks={[]}
      contentReadOnly
      contextLabel="仅关联正文"
      renderAssociationPicker={({ segments, onSelect }) => (
        <button
          onClick={() => onSelect({ ...target, source_segments: segments })}
        >
          选择目标
        </button>
      )}
      onChange={observe}
    />
  );
  expect(screen.queryByRole("button", { name: "编辑文本" })).toBeNull();
  expect(screen.queryByRole("button", { name: "音频" })).toBeNull();
  expect(screen.queryByRole("button", { name: "加粗" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 hello（1）"), { button: 0 });
  fireEvent.click(await screen.findByText("选择目标"));
  await waitFor(() => expect(observe.mock.lastCall?.[1]).toHaveLength(1));
  expect(observe.mock.lastCall?.[0]).toEqual(value);
});
it("仅正文模式禁用关联操作", () => {
  render(
    <VoiceEditor<TextLinkV3>
      mode="association"
      value={{ version: 2, text: "hello world", annotations: [] }}
      textLinks={[]}
      associationsReadOnly
      onChange={vi.fn()}
    />
  );
  expect(screen.getByRole("button", { name: "关联单词" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "关联短语" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "编辑文本" })).toBeEnabled();
});

it("仅关联模式可结束未完成的选择并继续保存", async () => {
  render(
    <VoiceEditor<TextLinkV3>
      mode="grammar"
      value={{ version: 2, text: "hello", annotations: [] }}
      textLinks={[]}
      contentReadOnly
      onChange={vi.fn()}
      renderAssociationPicker={() => <span>无可用目标</span>}
      renderActions={(ready) => <button disabled={!ready}>保存关联</button>}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  fireEvent.mouseDown(screen.getByLabelText("关联 hello（1）"), { button: 0 });
  expect(screen.getByRole("button", { name: "保存关联" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "结束关联" }));
  expect(screen.getByRole("button", { name: "保存关联" })).toBeEnabled();
  await waitFor(() => {
    const picker = screen.queryByText("无可用目标");
    if (picker) expect(picker).not.toBeVisible();
  });
});

it("清除旧释义的语法标注只改角色，不改文本关联和字形", () => {
  const onChange = vi.fn();
  const links = [
    { ...target, source_segments: [{ start: 0, end: 6, surface: "mother" }] }
  ];
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      textLinks={links}
      associationsReadOnly
      value={{
        version: 2,
        text: "mother helps",
        annotations: [
          { type: "emphasis", start: 0, end: 6, level: "core" },
          { type: "bold", start: 7, end: 12 }
        ]
      }}
      onChange={onChange}
    />
  );
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "清除语法标注" }));
  expect(onChange).toHaveBeenCalledWith(
    {
      version: 2,
      text: "mother helps",
      annotations: [{ type: "bold", start: 7, end: 12 }]
    },
    links
  );
});

it("释义删除重叠的同形词时确认受影响关联，撤销恢复到原词", async () => {
  const first = {
    ...target,
    source_segments: [{ start: 0, end: 3, surface: "had" }]
  };
  const second = {
    ...target,
    id: "second",
    source_segments: [{ start: 4, end: 7, surface: "had" }]
  };
  const observe = vi.fn();
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{
        version: 2,
        text: "had had enough",
        annotations: [
          { type: "bold", start: 0, end: 3 },
          { type: "underline", start: 4, end: 7 }
        ]
      }}
      textLinks={[first, second]}
      onChange={observe}
    />
  );
  const input = screen.getByLabelText("语音编辑器");
  fireEvent.input(input, {
    inputType: "deleteByCut",
    target: { value: "had enough", selectionStart: 0, selectionEnd: 0 }
  });
  fireEvent.click(await screen.findByText("确认修改"));
  await waitFor(() =>
    expect(observe.mock.lastCall?.[1]).toEqual([
      { ...second, source_segments: first.source_segments }
    ])
  );
  expect(observe.mock.lastCall?.[0].annotations).toEqual([
    { type: "underline", start: 0, end: 3 }
  ]);
  fireEvent.click(screen.getByLabelText("上一步"));
  expect(observe.mock.lastCall?.[1]).toEqual([first, second]);
});

it("释义可用键盘选词并打开关联目标", async () => {
  const picker = vi.fn((_props: AssociationPickerProps) => (
    <span>选择释义目标</span>
  ));
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{ version: 2, text: "one two", annotations: [] }}
      renderAssociationPicker={picker}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  const w = screen.getByRole("button", { name: "关联 two（2）" });
  expect(w.tabIndex).toBe(0);
  w.focus();
  fireEvent.keyDown(w, { key: "Enter" });
  expect(await screen.findByText("选择释义目标")).toBeVisible();
  expect(picker.mock.lastCall?.[0]).toMatchObject({
    segments: [{ start: 4, end: 7, surface: "two" }]
  });
});

it("释义已满 100 条关联时可点旧词检查但不能增加第 101 条", async () => {
  const links = Array.from({ length: 100 }, (_, i) => ({
    ...target,
    id: String(i),
    source_segments: [{ start: 2 * i, end: 2 * i + 1, surface: "a" }]
  }));
  const picker = vi.fn(() => <span>关联详情</span>);
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{ version: 2, text: "a ".repeat(100) + "b", annotations: [] }}
      textLinks={links}
      renderAssociationPicker={picker}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByLabelText("关联单词"));
  fireEvent.mouseDown(screen.getByLabelText("关联 b（101）"), { button: 0 });
  expect(picker).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toHaveTextContent("100");
  fireEvent.mouseDown(screen.getByLabelText("关联 a（1）"), { button: 0 });
  expect(await screen.findByText("关联详情")).toBeVisible();
});

it.each(["word", "phrase"])(
  "释义 %s 选词先检查词面和不连续片段上限",
  (kind) => {
    const word = "x".repeat(201);
    const phrase = kind === "phrase";
    const picker = vi.fn(() => <span>关联详情</span>);
    render(
      <VoiceEditor
        mode="association"
        textRole="definition"
        value={{
          version: 2,
          text: phrase ? "a b ".repeat(21) : word,
          annotations: []
        }}
        renderAssociationPicker={picker}
        onChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText(phrase ? "关联短语" : "关联单词"));
    for (let index = 0; index < (phrase ? 21 : 1); index++) {
      fireEvent.mouseDown(
        screen.getByLabelText(
          phrase ? `关联 a（${index * 2 + 1}）` : `关联 ${word}（1）`
        ),
        { button: 0 }
      );
    }
    expect(screen.getByRole("alert")).toHaveTextContent(phrase ? "20" : "200");
    expect(picker).not.toHaveBeenCalled();
  }
);

it("没有关联时剪切重复词也保留实际剩余词的格式", () => {
  const observe = vi.fn();
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{
        version: 2,
        text: "had had enough",
        annotations: [
          { type: "bold", start: 0, end: 3 },
          { type: "underline", start: 4, end: 7 }
        ]
      }}
      onChange={observe}
    />
  );
  fireEvent.input(screen.getByLabelText("语音编辑器"), {
    inputType: "deleteByCut",
    target: { value: "had enough", selectionStart: 0, selectionEnd: 0 }
  });
  expect(observe.mock.lastCall?.[0].annotations).toEqual([
    { type: "underline", start: 0, end: 3 }
  ]);
});

it("键盘可选择斜线后独立的词段", async () => {
  const picker = vi.fn((_props: AssociationPickerProps) => (
    <span>词段详情</span>
  ));
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{ version: 2, text: "and/or", annotations: [] }}
      renderAssociationPicker={picker}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "关联单词" }));
  const w = screen.getByRole("button", { name: /关联 or（/ });
  w.focus();
  fireEvent.keyDown(w, { key: " " });
  expect(await screen.findByText("词段详情")).toBeVisible();
  expect(picker.mock.lastCall?.[0]).toMatchObject({
    segments: [{ start: 4, end: 6, surface: "or" }]
  });
});

it("取消已选词导致短语拆成第 21 段时保留合法选区", () => {
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{ version: 2, text: "a a a" + " x a".repeat(19), annotations: [] }}
      renderAssociationPicker={() => null}
      onChange={vi.fn()}
    />
  );
  fireEvent.click(screen.getByLabelText("关联短语"));
  const pick = (index: number) =>
    fireEvent.mouseDown(screen.getByLabelText(`关联 a（${index}）`), {
      button: 0
    });
  pick(1);
  pick(2);
  for (let i = 3; i <= 41; i += 2) pick(i);
  expect(screen.queryByRole("alert")).toBeNull();
  pick(2);
  expect(screen.getByRole("alert")).toHaveTextContent("20");
});
