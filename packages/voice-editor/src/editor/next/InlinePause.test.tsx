import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RichTextAnnotation } from "@tsz/types";
import { VoiceEditor } from "./VoiceEditor";

it("跨行 Shift 点击沿用输入框锚点，反向越过停顿后仍能续选", () => {
  const onChange = vi.fn();
  const { container } = render(
    <VoiceEditor
      mode="association"
      value={{
        version: 2,
        text: "😀 a job\nfor you",
        annotations: [{ type: "pause", at: 3, duration_ms: 200 }]
      }}
      onChange={onChange}
    />
  );
  const input = screen.getByLabelText<HTMLTextAreaElement>("语音编辑器");
  input.focus();
  input.setSelectionRange(5, 5);
  const original = Object.getOwnPropertyDescriptor(
    document,
    "caretPositionFromPoint"
  );
  const hit = vi.fn();
  Object.defineProperty(document, "caretPositionFromPoint", {
    value: hit,
    configurable: true
  });
  const extend = (point: number) => {
    const glyph = container.querySelector(
      `[data-codepoint="${point}"] .tsz-ve-letter-text`
    )!;
    hit.mockReturnValue({ offsetNode: glyph.firstChild, offset: 0 });
    const event = { button: 0, shiftKey: true, clientX: 8, clientY: 30 };
    fireEvent.mouseDown(glyph, event);
    fireEvent.mouseUp(glyph, event);
    return [input.selectionStart, input.selectionEnd, input.selectionDirection];
  };
  try {
    expect(extend(12)).toEqual([5, 13, "forward"]);
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe(
      "job\nfor "
    );
    expect(extend(0)).toEqual([0, 5, "backward"]);
    expect(extend(6)).toEqual([5, 7, "forward"]);
    expect(onChange).not.toHaveBeenCalled();
  } finally {
    if (original)
      Object.defineProperty(document, "caretPositionFromPoint", original);
    else Reflect.deleteProperty(document, "caretPositionFromPoint");
  }
});

it("混合格式向编辑区外拖选后，裁切正文选区并恢复输入焦点", () => {
  const { container } = render(
    <>
      <VoiceEditor
        mode="association"
        value={{
          version: 2,
          text: "jobs instead",
          annotations: [{ type: "bold", start: 0, end: 4 }]
        }}
        onChange={vi.fn()}
      />
      <p>outside</p>
    </>
  );
  const strip = container.querySelector(".tsz-ve-strip")!;
  fireEvent.mouseDown(strip, { button: 0 });
  const range = document.createRange();
  range.setStart(
    container.querySelector('[data-codepoint="1"] .tsz-ve-letter-text')!
      .firstChild!,
    0
  );
  range.setEnd(screen.getByText("outside").firstChild!, 3);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.mouseUp(document.body, { button: 0 });
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  expect(document.activeElement === input).toBe(true);
  expect(input.selectionStart).toBe(1);
  expect(input.selectionEnd).toBe("jobs instead".length);
});

it.each<RichTextAnnotation>([
  { type: "bold", start: 2, end: 6 },
  { type: "italic", start: 2, end: 6 },
  { type: "emphasis", start: 2, end: 6, level: "core" },
  { type: "emphasis", start: 2, end: 6, level: "function" }
])("无停顿的 $type 文本按可见字形映射选区和光标", (annotation) => {
  const text = "😀 jobs instead";
  const { container } = render(
    <VoiceEditor
      mode="association"
      value={{ version: 2, text, annotations: [annotation] }}
      onChange={vi.fn()}
    />
  );
  const range = document.createRange();
  range.setStart(
    container.querySelector('[data-codepoint="7"] .tsz-ve-letter-text')!
      .firstChild!,
    0
  );
  range.setEnd(
    container.querySelector('[data-codepoint="13"] .tsz-ve-letter-text')!
      .firstChild!,
    1
  );
  fireEvent.mouseDown(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.mouseUp(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  expect(document.activeElement).toBe(input);
  expect(input.selectionStart).toBe(8);
  expect(input.selectionEnd).toBe(text.length);
  expect(container.querySelectorAll(".is-text-selected")).toHaveLength(7);
  input.setSelectionRange(8, 8);
  fireEvent.select(input);
  expect(
    container.querySelector(".tsz-ve-inline-caret")!.parentElement
  ).toHaveAttribute("data-codepoint", "7");
});

it.each(["a b  ", "a b\n\n", "a b \n\n  "])(
  "点击尾部空白保留正文位置：%j",
  (text) => {
    const { container } = render(
      <VoiceEditor
        mode="grammar"
        value={{
          version: 2,
          text,
          annotations: [{ type: "pause", at: 1, duration_ms: 200 }]
        }}
        onChange={vi.fn()}
      />
    );
    const strip = container.querySelector(".tsz-ve-strip")!;
    const range = document.createRange();
    range.selectNodeContents(strip);
    range.collapse(false);
    fireEvent.mouseDown(container.querySelector(".tsz-ve-strip")!, {
      button: 0
    });
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.mouseUp(strip, { button: 0, clientX: 20, clientY: 300 });
    const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
    expect(input.selectionStart).toBe(text.length);
    expect(input.selectionEnd).toBe(text.length);
    expect(input).toHaveValue(text);
    expect(container.querySelectorAll(".tsz-ve-inline-caret")).toHaveLength(1);
  }
);

it.each([4, 6, 7, 8, 9])("键盘光标在空白码点 %i 仍可显示", (point) => {
  const { container } = render(
    <VoiceEditor
      mode="grammar"
      value={{
        version: 2,
        text: "a b  \n\n  ",
        annotations: [{ type: "pause", at: 1, duration_ms: 200 }]
      }}
      onChange={vi.fn()}
    />
  );
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.focus();
  input.setSelectionRange(point, point);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  const caret = container.querySelector(".tsz-ve-inline-caret");
  expect(caret).not.toBeNull();
  const anchor = caret!.parentElement!;
  expect(
    Number(anchor.dataset.codepoint) +
      (caret!.getAttribute("data-edge") === "after"
        ? Array.from(anchor.dataset.letter!).length
        : 0)
  ).toBe(point);
});

it.each([
  ["Home", 7, 5],
  ["End", 6, 8],
  ["Home", 4, 4],
  ["End", 4, 4]
] as const)("%s 从码点 %i 定位到当前行的 %i", (key, from, to) => {
  const { container } = render(
    <VoiceEditor
      mode="grammar"
      value={{
        version: 2,
        text: "a b\n\nxyz",
        annotations: [{ type: "pause", at: 1, duration_ms: 200 }]
      }}
      onChange={vi.fn()}
    />
  );
  for (const element of container.querySelectorAll<HTMLElement>(
    "[data-codepoint]"
  )) {
    const point = Number(element.dataset.codepoint);
    const top = point < 4 ? 0 : point < 5 ? 20 : 40;
    const left = point < 4 ? point * 10 : Math.max(0, point - 5) * 10;
    const width = /\s/u.test(element.dataset.letter!) ? 0 : 10;
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
      x: left,
      y: top,
      top,
      bottom: top + 10,
      left,
      right: left + width,
      width,
      height: 10,
      toJSON: () => ({})
    });
  }
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  input.focus();
  input.setSelectionRange(from, from);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  fireEvent.keyDown(input, { key });
  expect(input.selectionStart).toBe(to);
  expect(input.selectionEnd).toBe(to);
});

it("跨行内停顿选字按原文映射，标签不进入正文或斜体范围", () => {
  const text = "😀 jobs instead";
  const onChange = vi.fn();
  const { container } = render(
    <VoiceEditor
      mode="grammar"
      value={{
        version: 2,
        text,
        annotations: [{ type: "pause", at: 6, duration_ms: 200 }]
      }}
      onChange={onChange}
    />
  );
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  const range = document.createRange();
  range.setStart(
    container.querySelector('[data-codepoint="0"] .tsz-ve-letter-text')!
      .firstChild!,
    0
  );
  range.setEnd(
    container.querySelector('[data-codepoint="13"] .tsz-ve-letter-text')!
      .firstChild!,
    1
  );
  fireEvent.mouseDown(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.mouseUp(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  expect(input).toHaveValue(text);
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(text.length);
  expect(document.activeElement).toBe(input);
  expect(
    container.querySelectorAll(".tsz-ve-letter.is-text-selected")
  ).toHaveLength(12);
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "斜体" }));
  expect(onChange.mock.lastCall?.[0]).toEqual({
    version: 2,
    text,
    annotations: [
      { type: "italic", start: 0, end: 14 },
      { type: "pause", at: 6, duration_ms: 200 }
    ]
  });
});

it("标签后方选区、键盘光标和原文编辑使用同一套码点", () => {
  const text = "jobs instead";
  const onChange = vi.fn();
  const { container } = render(
    <VoiceEditor
      mode="grammar"
      value={{
        version: 2,
        text,
        annotations: [{ type: "pause", at: 4, duration_ms: 200 }]
      }}
      onChange={onChange}
    />
  );
  const input = screen.getByLabelText("语音编辑器") as HTMLTextAreaElement;
  const range = document.createRange();
  range.setStart(
    container.querySelector('[data-codepoint="5"] .tsz-ve-letter-text')!
      .firstChild!,
    0
  );
  range.setEnd(
    container.querySelector('[data-codepoint="11"] .tsz-ve-letter-text')!
      .firstChild!,
    1
  );
  fireEvent.mouseDown(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.mouseUp(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  expect(input.selectionStart).toBe(5);
  expect(input.selectionEnd).toBe(12);
  expect(container.querySelector(".tsz-ve-selection-status")).toHaveTextContent(
    "已选中 instead"
  );
  fireEvent.doubleClick(
    [...container.querySelectorAll(".tsz-ve-token")].find(
      (word) => word.textContent === "jobs"
    )!
  );
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(4);
  input.setSelectionRange(5, 5);
  fireEvent.mouseUp(input);
  fireEvent.select(input);
  expect(container.querySelector(".tsz-ve-inline-caret")).toHaveAttribute(
    "data-edge",
    "before"
  );
  expect(
    container.querySelector(".tsz-ve-inline-caret")!.parentElement
  ).toHaveAttribute("data-codepoint", "5");
  const endRange = document.createRange();
  endRange.setStart(
    container.querySelector('[data-codepoint="11"] .tsz-ve-letter-text')!
      .firstChild!,
    1
  );
  endRange.collapse(true);
  const original = Object.getOwnPropertyDescriptor(
    document,
    "caretRangeFromPoint"
  );
  Object.defineProperty(document, "caretRangeFromPoint", {
    configurable: true,
    value: vi.fn(() => endRange)
  });
  range.setEnd(range.startContainer, range.startOffset);
  fireEvent.mouseDown(container.querySelector(".tsz-ve-strip")!, { button: 0 });
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  try {
    fireEvent.mouseUp(container.querySelector(".tsz-ve-strip")!, {
      button: 0,
      clientX: 500,
      clientY: 10
    });
    expect(input.selectionStart).toBe(text.length);
    expect(input.selectionEnd).toBe(text.length);
  } finally {
    if (original)
      Object.defineProperty(document, "caretRangeFromPoint", original);
    else Reflect.deleteProperty(document, "caretRangeFromPoint");
  }
  fireEvent.change(input, { target: { value: "new jobs instead" } });
  expect(onChange.mock.lastCall?.[0].text).toBe("new jobs instead");
  expect(onChange.mock.lastCall?.[0].annotations).toContainEqual({
    type: "pause",
    at: 8,
    duration_ms: 200
  });
});
