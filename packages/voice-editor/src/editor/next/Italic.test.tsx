import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RichTextV2 } from "@tsz/types";
import {
  normalizeRichTextV2,
  validateRichTextV2
} from "@nyaapet/tsz-frontend-core/voice/core";
import { RichTextReadOnly } from "@nyaapet/tsz-frontend-core/voice/reader";
import { annotationsToMarks, marksToAnnotations, remapMarks } from "./tokens";
import { VoiceEditor } from "./VoiceEditor";
import { editRichText } from "@nyaapet/tsz-frontend-core/voice/core";

function select(start: number, end: number) {
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.focus();
  input.setSelectionRange(start, end);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  return input;
}

function clipboard(plain = "", html = "") {
  const data = new Map([
    ["text/plain", plain],
    ["text/html", html]
  ]);
  return {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? ""
  };
}

it("从带关联的释义复制部分文字，覆盖例句同名词时只替换选中范围的字形，能整步撤销", () => {
  const source = render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{
        version: 2,
        text: "😀 use we now",
        annotations: [
          { type: "bold", start: 2, end: 8 },
          { type: "italic", start: 6, end: 8 },
          { type: "underline", start: 7, end: 12 }
        ]
      }}
      textLinks={[
        {
          id: "original",
          source_segments: [{ start: 6, end: 8, surface: "we" }]
        }
      ]}
      onChange={vi.fn()}
    />
  );
  const clipboardData = clipboard();
  fireEvent.copy(select(7, 9), { clipboardData });
  expect(clipboardData.getData("text/plain")).toBe("we");
  source.unmount();

  const before: RichTextV2 = {
    version: 2,
    text: "😀 we we",
    annotations: [
      { type: "underline", start: 2, end: 4 },
      { type: "italic", start: 5, end: 7 }
    ]
  };
  const onChange = vi.fn();
  render(
    <VoiceEditor
      mode="grammar"
      textRole="example"
      textLinks={[]}
      value={before}
      onChange={onChange}
    />
  );
  const input = select(3, 5);
  fireEvent.paste(input, { clipboardData });
  fireEvent.keyUp(input, { key: "v", ctrlKey: true });
  expect(onChange).toHaveBeenCalledOnce();
  expect(onChange.mock.lastCall).toEqual([
    {
      version: 2,
      text: "😀 we we",
      annotations: [
        { type: "italic", start: 2, end: 4 },
        { type: "bold", start: 2, end: 4 },
        { type: "underline", start: 3, end: 4 },
        { type: "italic", start: 5, end: 7 }
      ]
    },
    []
  ]);
  expect([input.selectionStart, input.selectionEnd]).toEqual([5, 5]);
  select(3, 5);
  expect(screen.getByRole("button", { name: "加粗" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  expect(screen.getByRole("button", { name: "下划线" })).toHaveAttribute(
    "aria-pressed",
    "false"
  );
  fireEvent.keyDown(input, { key: "z", ctrlKey: true });
  expect(onChange.mock.lastCall).toEqual([before, []]);
});

it("用加粗文字覆盖同一词的前缀时保留连读，撤销只还原字形", () => {
  const onChange = vi.fn();
  const liaison = {
    type: "liaison" as const,
    start: 1,
    end: 4,
    start_len: 1,
    end_len: 1
  };
  const value: RichTextV2 = {
    version: 2,
    text: "we believe",
    annotations: [liaison]
  };
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={value}
      onChange={onChange}
    />
  );
  const input = select(3, 5);
  fireEvent.paste(input, { clipboardData: clipboard("be", "<b>be</b>") });
  expect(screen.queryByRole("button", { name: "确认修改" })).toBeNull();
  expect(onChange.mock.lastCall?.[0].annotations).toEqual([
    liaison,
    { type: "bold", start: 3, end: 5 }
  ]);
  fireEvent.keyDown(input, { key: "z", ctrlKey: true });
  expect(onChange.mock.lastCall?.[0]).toEqual(value);
});

it("粘贴网页时仅保留可见文字的实际样式，识别继承和显式取消", () => {
  const onChange = vi.fn();
  render(
    <VoiceEditor
      mode="association"
      value={{ version: 2, text: "", annotations: [] }}
      onChange={onChange}
    />
  );
  const clipboardData = clipboard(
    "we can",
    '<html><head><title>Document1</title></head><body><b><i><span style="font-weight:inherit;font-style:unset">we</span></i></b> <span style="display:none">hidden</span><u style="text-decoration:none">can</u></body></html>'
  );
  fireEvent.paste(select(0, 0), { clipboardData });
  expect(onChange.mock.lastCall?.[0]).toEqual({
    version: 2,
    text: "we can",
    annotations: [
      { type: "italic", start: 0, end: 2 },
      { type: "bold", start: 0, end: 2 }
    ]
  });
});

it("外部富文本按原文换行、字重和嵌套样式粘贴，保留两侧格式", () => {
  const onChange = vi.fn();
  render(
    <VoiceEditor
      mode="association"
      textRole="definition"
      value={{
        version: 2,
        text: "😀 xx!",
        annotations: [{ type: "italic", start: 2, end: 5 }]
      }}
      onChange={onChange}
    />
  );
  const input = select(3, 5);
  const clipboardData = clipboard(
    "We can\r\ntry.",
    '<p><span style="font-weight:700">We</span> <i>can</i></p>\n<p><u><b>try</b></u>.</p>'
  );
  fireEvent.paste(input, { clipboardData });
  expect(onChange.mock.lastCall?.[0]).toEqual({
    version: 2,
    text: "😀 We can\ntry.!",
    annotations: [
      { type: "bold", start: 2, end: 4 },
      { type: "italic", start: 5, end: 8 },
      { type: "bold", start: 9, end: 12 },
      { type: "underline", start: 9, end: 12 },
      { type: "italic", start: 13, end: 14 }
    ]
  });
  expect(input.selectionEnd).toBe(14);
});

it("在相同单词前粘贴带格式的副本时，原词的关联和读法跟随原词", () => {
  const onChange = vi.fn();
  const link = {
    id: "had",
    source_segments: [{ start: 0, end: 3, surface: "had" }]
  };
  const reading = {
    ...link,
    id: "reading",
    target_word_id: "have",
    target_pos_id: "verb",
    target_form_id: "past",
    target_variant_id: "uk",
    target_dialect: "uk" as const
  };
  render(
    <VoiceEditor
      mode="association"
      restoreTextLinksOnCorrection
      value={{ version: 2, text: "had enough", annotations: [] }}
      textLinks={[link]}
      readingLinks={[reading]}
      onChange={onChange}
    />
  );
  fireEvent.paste(select(0, 0), {
    clipboardData: clipboard("had ", "<b>had</b> ")
  });
  const original = [{ start: 4, end: 7, surface: "had" }];
  expect(onChange.mock.lastCall).toEqual([
    {
      version: 2,
      text: "had had enough",
      annotations: [{ type: "bold", start: 0, end: 3 }]
    },
    [{ ...link, source_segments: original }],
    [{ ...reading, source_segments: original }]
  ]);
});

it("替换已关联词时先确认，确认后一次应用粘贴文字及格式", async () => {
  const onChange = vi.fn();
  render(
    <VoiceEditor
      mode="association"
      value={{ version: 2, text: "our job", annotations: [] }}
      textLinks={[
        { id: "job", source_segments: [{ start: 4, end: 7, surface: "job" }] }
      ]}
      onChange={onChange}
    />
  );
  const input = select(4, 7);
  const clipboardData = clipboard("work", "<strong>work</strong>");
  fireEvent.paste(input, { clipboardData });
  expect(input).toHaveValue("our job");
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "确认修改" }));
  expect(onChange.mock.lastCall).toEqual([
    {
      version: 2,
      text: "our work",
      annotations: [{ type: "bold", start: 4, end: 8 }]
    },
    []
  ]);
});

it("释义例句格式共用选区、独立部分取消，清空和撤销保留业务关联", () => {
  const value: RichTextV2 = { version: 2, text: "a job", annotations: [] };
  const link = {
    id: "job",
    source_segments: [{ start: 2, end: 5, surface: "job" }]
  };
  const onChange = vi.fn();
  const view = render(
    <VoiceEditor
      mode="association"
      value={value}
      textLinks={[link]}
      onChange={onChange}
    />
  );
  const formats = ["加粗", "斜体", "下划线"];
  const buttons = new Map(
    formats.map((name) => [name, screen.getByRole("button", { name })])
  );
  for (const button of buttons.values()) expect(button).toBeDisabled();
  select(2, 5);
  for (const name of formats) {
    const button = buttons.get(name)!;
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  }
  const saved = onChange.mock.lastCall?.[0] as RichTextV2;
  expect(saved.annotations).toEqual([
    { type: "italic", start: 2, end: 5 },
    { type: "bold", start: 2, end: 5 },
    { type: "underline", start: 2, end: 5 }
  ]);
  expect(onChange.mock.lastCall?.[1]).toEqual([link]);
  expect(
    view.container.querySelectorAll(".is-bold.is-italic.is-underline")
  ).toHaveLength(3);
  select(3, 4);
  fireEvent.click(buttons.get("下划线")!);
  expect(
    onChange.mock.lastCall?.[0].annotations.filter(
      (item: { type: string }) => item.type === "underline"
    )
  ).toEqual([
    { type: "underline", start: 2, end: 3 },
    { type: "underline", start: 4, end: 5 }
  ]);
  const undo = screen.getByRole("button", { name: "上一步" });
  fireEvent.click(undo);
  expect(onChange.mock.lastCall?.[0]).toEqual(saved);
  fireEvent.click(screen.getByRole("button", { name: "清空标注" }));
  expect(onChange.mock.lastCall).toEqual([value, [link]]);
  fireEvent.click(undo);
  expect(onChange.mock.lastCall?.[0]).toEqual(saved);
  view.unmount();
  const reopened = render(
    <VoiceEditor mode="association" value={saved} onChange={vi.fn()} />
  );
  expect(
    reopened.container.querySelectorAll(".is-bold.is-italic.is-underline")
  ).toHaveLength(3);
});

it.each(["bold", "underline"] as const)(
  "%s 按码点归一化和改字裁切，输入降级与编辑器保持一致",
  (type) => {
    const value: RichTextV2 = {
      version: 2,
      text: "😀 jobs",
      annotations: [
        { type, start: 2, end: 4 },
        { type, start: 4, end: 6 },
        { type: "italic", start: 2, end: 6 }
      ]
    };
    const normalized = normalizeRichTextV2(value);
    expect(normalized.annotations.filter((item) => item.type === type)).toEqual(
      [{ type, start: 2, end: 6 }]
    );
    expect(normalizeRichTextV2(normalized)).toEqual(normalized);
    const changed = editRichText(normalized, "😀 joXs");
    expect(changed.annotations.filter((item) => item.type === type)).toEqual([
      { type, start: 2, end: 4 },
      { type, start: 5, end: 6 }
    ]);
    for (const [start, end] of [
      [2, 2],
      [0, 9],
      [0, 6]
    ]) {
      expect(
        validateRichTextV2({
          version: 2,
          text: "a\njobs",
          annotations: [{ type, start: start!, end: end! }]
        })
      ).not.toEqual([]);
    }
    const { container } = render(<RichTextReadOnly value={normalized} />);
    expect(container.querySelector(`.tsz-ve-${type}`)).toHaveTextContent(
      "jobs"
    );
    expect(container.querySelector(".tsz-ve-italic")).toHaveTextContent("jobs");
  }
);

it("格式写入口关闭仍读取已有格式，只读也不能修改", () => {
  const value: RichTextV2 = {
    version: 2,
    text: "jobs",
    annotations: [{ type: "bold", start: 0, end: 4 }]
  };
  const onChange = vi.fn();
  const view = render(
    <VoiceEditor
      mode="association"
      textFormattingEnabled={false}
      value={value}
      onChange={onChange}
    />
  );
  expect(screen.queryByRole("button", { name: "加粗" })).toBeNull();
  expect(view.container.querySelectorAll(".is-bold")).toHaveLength(4);
  expect(onChange).not.toHaveBeenCalled();
  view.rerender(
    <VoiceEditor
      mode="association"
      readOnly
      value={value}
      onChange={onChange}
    />
  );
  for (const name of ["加粗", "斜体", "下划线", "清除模式"])
    expect(screen.getByRole("button", { name })).toBeDisabled();
  expect(onChange).not.toHaveBeenCalled();
});

it("斜体按选区设置、部分取消、撤销和重做，保存重开后与加粗及发音标注共存", () => {
  const value: RichTextV2 = {
    version: 2,
    text: "a job",
    annotations: [
      { type: "emphasis", start: 2, end: 5, level: "core" },
      { type: "phoneme", start: 2, end: 5, alphabet: "ipa", phoneme: "dʒɒb" }
    ]
  };
  const onChange = vi.fn();
  const view = render(
    <VoiceEditor mode="grammar" value={value} onChange={onChange} />
  );
  const italic = screen.getByRole("button", { name: "斜体" });
  expect(italic).toBeDisabled();
  select(2, 5);
  fireEvent.mouseDown(italic);
  fireEvent.click(italic);
  expect(italic).toHaveAttribute("aria-pressed", "true");
  expect(onChange.mock.lastCall?.[0].annotations).toEqual([
    ...value.annotations,
    { type: "italic", start: 2, end: 5 }
  ]);
  select(3, 4);
  fireEvent.click(italic);
  expect(
    onChange.mock.lastCall?.[0].annotations.filter(
      (item: { type: string }) => item.type === "italic"
    )
  ).toEqual([
    { type: "italic", start: 2, end: 3 },
    { type: "italic", start: 4, end: 5 }
  ]);
  fireEvent.click(screen.getByRole("button", { name: "上一步" }));
  expect(onChange.mock.lastCall?.[0].annotations).toContainEqual({
    type: "italic",
    start: 2,
    end: 5
  });
  fireEvent.click(screen.getByRole("button", { name: "下一步" }));
  const saved = onChange.mock.lastCall?.[0] as RichTextV2;
  expect(saved.annotations.filter((item) => item.type !== "italic")).toEqual(
    value.annotations
  );
  view.unmount();
  const reopened = render(
    <VoiceEditor mode="grammar" value={saved} onChange={vi.fn()} />
  );
  expect(
    [...reopened.container.querySelectorAll(".tsz-ve-letter.is-italic")].map(
      (node) => node.textContent
    )
  ).toEqual(["j", "b"]);
  select(4, 5);
  expect(screen.getByRole("button", { name: "斜体" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

it("斜体按 Unicode 码点归一化，与其他标注独立，改字只移除受影响片段", () => {
  const value: RichTextV2 = {
    version: 2,
    text: "😀 jobs",
    annotations: [
      { type: "italic", start: 2, end: 4 },
      { type: "italic", start: 4, end: 6 },
      { type: "emphasis", start: 2, end: 6, level: "core" }
    ]
  };
  const normalized = normalizeRichTextV2(value);
  expect(normalized.annotations).toEqual([
    { type: "emphasis", start: 2, end: 6, level: "core" },
    { type: "italic", start: 2, end: 6 }
  ]);
  expect(normalizeRichTextV2(normalized)).toEqual(normalized);
  const mapped = remapMarks(
    value.text,
    "😀 joXs",
    annotationsToMarks(normalized)
  );
  expect(
    marksToAnnotations("😀 joXs", mapped).filter(
      (item) => item.type === "italic"
    )
  ).toEqual([
    { type: "italic", start: 2, end: 4 },
    { type: "italic", start: 5, end: 6 }
  ]);
  for (const [start, end] of [
    [2, 2],
    [0, 9],
    [0, 6]
  ]) {
    expect(
      validateRichTextV2({
        version: 2,
        text: "a\njobs",
        annotations: [{ type: "italic", start: start!, end: end! }]
      })
    ).not.toEqual([]);
  }
});

it("只读预览只对指定范围显示斜体，并保留加粗", () => {
  const { container } = render(
    <RichTextReadOnly
      value={{
        version: 2,
        text: "a job",
        annotations: [
          { type: "italic", start: 3, end: 5 },
          { type: "emphasis", start: 2, end: 5, level: "core" }
        ]
      }}
    />
  );
  expect(container.querySelector("i.tsz-ve-italic")).toHaveTextContent("ob");
  expect(container.querySelectorAll("i.tsz-ve-italic")).toHaveLength(1);
  expect(container.querySelectorAll("strong")[1]).toContainElement(
    container.querySelector("i.tsz-ve-italic")
  );
});

it("整词斜体删除中间字母后，选区仍识别为斜体且可一次取消", () => {
  const onChange = vi.fn();
  render(
    <VoiceEditor
      mode="grammar"
      value={{
        version: 2,
        text: "jobs",
        annotations: [{ type: "italic", start: 0, end: 4 }]
      }}
      onChange={onChange}
    />
  );
  const input = screen.getByLabelText("语音编辑器");
  fireEvent.change(input, { target: { value: "jbs" } });
  const confirm = screen.queryByRole("button", { name: "确认修改" });
  if (confirm) fireEvent.click(confirm);
  expect(input).toHaveValue("jbs");
  select(0, 3);
  const italic = screen.getByRole("button", { name: "斜体" });
  expect(italic).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(italic);
  expect(onChange.mock.lastCall?.[0]).toEqual({
    version: 2,
    text: "jbs",
    annotations: []
  });
});

it("清空标注移除斜体，清除模式只取消连读和停顿", () => {
  const value: RichTextV2 = {
    version: 2,
    text: "a job",
    annotations: [{ type: "italic", start: 2, end: 5 }]
  };
  const onChange = vi.fn();
  render(<VoiceEditor mode="grammar" value={value} onChange={onChange} />);
  const clear = screen.getByRole("button", { name: "清空标注" });
  expect(clear).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "清除模式" }));
  fireEvent.mouseDown(screen.getByLabelText("job 的第 1 个字母 j"), {
    button: 0
  });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(clear);
  expect(onChange.mock.lastCall?.[0]).toEqual({ ...value, annotations: [] });
});

it("跨词下划线包含词间空白，编辑与阅读展示同一范围", () => {
  const value: RichTextV2 = {
    version: 2,
    text: "job today",
    annotations: [{ type: "underline", start: 0, end: 9 }]
  };
  const editor = render(
    <VoiceEditor mode="association" value={value} onChange={vi.fn()} />
  );
  expect(
    editor.container.querySelector(".tsz-ve-whitespace.tsz-ve-underline")
      ?.textContent
  ).toBe(" ");
  editor.unmount();
  const reader = render(<RichTextReadOnly value={value} />);
  expect(reader.container.querySelector(".tsz-ve-underline")).toHaveTextContent(
    "job today"
  );
});
