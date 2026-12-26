import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  FilePicker,
  FileDropZone,
  ImageStrip,
  AudioPlayButton,
  HighlightedText,
  createHighlightPattern
} from "./index";

it("搜索高亮全部匹配，输入按字面值处理", () => {
  const { container } = render(
    <HighlightedText query="C++">{"C++ 和 c++ 不是 C"}</HighlightedText>
  );
  expect(
    Array.from(container.querySelectorAll("mark"), (n) => n.textContent)
  ).toEqual(["C++", "c++"]);
  expect(createHighlightPattern("[")?.test("a[b")).toBe(true);
});
it("选择后清空原生值，允许重选同一个文件", () => {
  const changed = vi.fn();
  render(<FilePicker aria-label="附件" accept=".txt" onFiles={changed} />);
  const input = screen.getByLabelText("附件");
  const file = new File(["a"], "sample.txt");
  for (let i = 0; i < 2; i++)
    fireEvent.change(input, { target: { files: [file] } });
  expect(changed).toHaveBeenCalledTimes(2);
  expect(changed).toHaveBeenCalledWith([file]);
  expect(input).toHaveValue("");
});
it("区分拖入和粘贴，仅拦截有文件的事件，禁用后不读取", () => {
  const files = [new File([], "note.txt")];
  const changed = vi.fn();
  const renderZone = (disabled = false) => (
    <FileDropZone disabled={disabled} onFiles={changed} hint="松开添加">
      内容
    </FileDropZone>
  );
  const view = render(renderZone());
  const zone = screen.getByText("内容");
  expect(fireEvent.paste(zone, { clipboardData: { files: [] } })).toBe(true);
  fireEvent.dragOver(zone, { dataTransfer: { types: ["Files"] } });
  expect(screen.getByText("松开添加")).toBeVisible();
  fireEvent.drop(zone, { dataTransfer: { files } });
  expect(changed).toHaveBeenCalledWith(files, "drop");
  fireEvent.paste(zone, { clipboardData: { files } });
  expect(changed).toHaveBeenCalledWith(files, "paste");
  view.rerender(renderZone(true));
  expect(fireEvent.drop(zone, { dataTransfer: { files } })).toBe(false);
  expect(changed).toHaveBeenCalledTimes(2);
});
it("播放忙时禁止重复触发，当前状态对键盘可见", () => {
  const play = vi.fn();
  const view = render(<AudioPlayButton label="播放" onPlay={play} />);
  fireEvent.click(screen.getByRole("button", { name: "播放" }));
  view.rerender(<AudioPlayButton label="播放" loading onPlay={play} />);
  fireEvent.click(screen.getByRole("button", { name: "播放" }));
  expect(play).toHaveBeenCalledOnce();
});
it("缩略图用稳定标识移除，缺图不提供预览", () => {
  const remove = vi.fn();
  render(
    <ImageStrip
      items={[
        { id: "one", name: "甲", src: "data:image/png;base64,AA==" },
        { id: "two", name: "乙" }
      ]}
      onRemove={remove}
    />
  );
  expect(screen.queryByRole("button", { name: "预览乙" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "移除甲" }));
  expect(remove).toHaveBeenCalledWith("one");
});

it("正则无需捕获组，多个捕获组也不重复原文或改变 lastIndex", () => {
  const source = "one 两个 ONE";
  const pattern = /(o)(ne)/gi;
  pattern.lastIndex = 3;
  const view = render(
    <HighlightedText query={/one/i}>{source}</HighlightedText>
  );
  expect(view.container.textContent).toBe(source);
  expect(
    Array.from(view.container.querySelectorAll("mark"), (el) => el.textContent)
  ).toEqual(["one", "ONE"]);
  view.rerender(<HighlightedText query={pattern}>{source}</HighlightedText>);
  expect(view.container.textContent).toBe(source);
  expect(pattern.lastIndex).toBe(3);
});
