import type { RichTextAnnotation } from "@tsz/types";
import type { MarkState } from "./tokens";

const tags = { bold: "strong", italic: "em", underline: "u" } as const;
type Format = keyof typeof tags;
type FormatRange = Extract<RichTextAnnotation, { type: Format }>;
const formats = Object.keys(tags) as Format[];

function isFormat(mark: RichTextAnnotation): mark is FormatRange {
  return (
    mark.type === "bold" || mark.type === "italic" || mark.type === "underline"
  );
}

// 按选区裁切后分段，让交叉的样式也能组成合法 HTML。只序列化字形和原文。
export function copyFormattedText(
  clipboard: DataTransfer,
  input: HTMLTextAreaElement,
  marks: MarkState
) {
  const text = input.value.slice(input.selectionStart, input.selectionEnd);
  if (!text) return false;
  const start = Array.from(input.value.slice(0, input.selectionStart)).length;
  const points = Array.from(text);
  const end = start + points.length;
  const ranges = marks.passthrough
    .filter(isFormat)
    .filter((mark) => mark.start < end && mark.end > start);
  if (!ranges.length) return false;
  const bounds = new Set([start, end]);
  for (const mark of ranges) {
    bounds.add(Math.max(start, mark.start));
    bounds.add(Math.min(end, mark.end));
  }
  const root = document.createElement("span");
  root.style.whiteSpace = "pre-wrap";
  let left = start;
  for (const right of [...bounds].sort((a, b) => a - b)) {
    if (right === left) continue;
    let parent: HTMLElement = root;
    for (const format of formats) {
      if (
        ranges.some(
          (mark) =>
            mark.type === format && mark.start <= left && mark.end >= right
        )
      ) {
        parent = parent.appendChild(document.createElement(tags[format]));
      }
    }
    parent.append(points.slice(left - start, right - start).join(""));
    left = right;
  }
  clipboard.setData("text/plain", text);
  clipboard.setData("text/html", root.outerHTML);
  return true;
}

type Styles = Record<Format, boolean>;

function inlineStyles(node: HTMLElement, inherited: Styles): Styles {
  const { fontWeight, fontStyle, textDecoration, textDecorationLine } =
    node.style;
  const decoration = textDecorationLine || textDecoration;
  const inherits = (value: string) => value === "inherit" || value === "unset";
  const bold = fontWeight
    ? fontWeight === "bold" ||
      fontWeight === "bolder" ||
      Number(fontWeight) >= 600
    : inherited.bold || node.matches("b,strong");
  const italic = fontStyle
    ? fontStyle === "italic" || fontStyle.startsWith("oblique")
    : inherited.italic || node.matches("i,em");
  return {
    bold: inherits(fontWeight) ? inherited.bold : bold,
    italic: inherits(fontStyle) ? inherited.italic : italic,
    underline:
      inherited.underline ||
      (decoration
        ? decoration.split(/\s+/).includes("underline")
        : node.matches("u"))
  };
}

// 纯文本决定空格和段落。Word 和网页的 HTML 常带额外缩进或用块标签表示换行。
function readFormats(html: string, text: string): FormatRange[] {
  const template = document.createElement("template");
  template.innerHTML = html;
  const points = Array.from(text);
  const styles: Styles[] = [];
  let index = 0;
  const visit = (node: Node, inherited: Styles): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      for (const char of node.textContent ?? "") {
        if (/\s/u.test(char)) {
          if (index < points.length && /\s/u.test(points[index]!))
            styles[index++] = inherited;
          continue;
        }
        while (index < points.length && /\s/u.test(points[index]!)) index++;
        if (char !== points[index]) return false;
        styles[index++] = inherited;
      }
      return true;
    }
    if (
      !(node instanceof HTMLElement) ||
      node.matches("script,style,noscript,template,title,[hidden]") ||
      node.style.display === "none"
    )
      return true;
    const current = inlineStyles(node, inherited);
    return Array.from(node.childNodes).every((child) => visit(child, current));
  };
  const plain = { bold: false, italic: false, underline: false };
  for (const child of template.content.childNodes) {
    if (!visit(child, plain)) return [];
  }
  if (points.slice(index).some((char) => /\S/u.test(char))) return [];

  const ranges: FormatRange[] = [];
  for (const type of formats) {
    let start: number | undefined;
    for (let i = 0; i <= points.length; i++) {
      if (styles[i]?.[type] && points[i] !== "\n") {
        start ??= i;
      } else if (start !== undefined) {
        ranges.push({ type, start, end: i });
        start = undefined;
      }
    }
  }
  return ranges;
}

export interface FormattedPaste {
  start: number;
  end: number;
  caret: number;
  formats: FormatRange[];
}

export function readFormattedPaste(
  clipboard: DataTransfer,
  input: HTMLTextAreaElement,
  normalizeTabs: boolean
) {
  const html = clipboard.getData("text/html");
  if (!html) return;
  const plain = clipboard.getData("text/plain").replace(/\r\n?/g, "\n");
  if (!plain) return;
  const text = normalizeTabs ? plain.replace(/\t/g, " ") : plain;
  const ranges = readFormats(html, text);
  if (!ranges.length) return;
  const prefix = input.value.slice(0, input.selectionStart);
  const start = Array.from(prefix).length;
  return {
    value: prefix + text + input.value.slice(input.selectionEnd),
    paste: {
      start,
      end: Array.from(input.value.slice(0, input.selectionEnd)).length,
      caret: start + Array.from(text).length,
      formats: ranges
    }
  };
}

// 覆盖相同文字也要换掉旧字形，不能从正文 diff 猜选区。其余标注沿用 remapMarks。
export function pasteFormats(
  original: MarkState,
  remapped: MarkState,
  paste: FormattedPaste
) {
  const { start, end } = paste;
  const delta = paste.caret - end;
  const kept: RichTextAnnotation[] = remapped.passthrough.filter(
    (mark) => !isFormat(mark)
  );
  for (const mark of original.passthrough) {
    if (!isFormat(mark)) continue;
    if (mark.start < start)
      kept.push({ ...mark, end: Math.min(mark.end, start) });
    if (mark.end > end)
      kept.push({
        ...mark,
        start: Math.max(mark.start, end) + delta,
        end: mark.end + delta
      });
  }
  for (const mark of paste.formats)
    kept.push({ ...mark, start: start + mark.start, end: start + mark.end });
  return kept;
}
