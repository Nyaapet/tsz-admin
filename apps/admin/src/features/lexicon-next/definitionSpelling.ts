import type { toRichTextV2 } from "@tsz/voice-editor/core";

export interface DefinitionSpelling {
  from: string;
  to: string;
}

// 只投影到阅读视图。富文本标注以码点为单位，拼写长度变化时同步移动边界。
export function displayDefinition(
  content: ReturnType<typeof toRichTextV2>,
  spelling?: DefinitionSpelling
) {
  if (!spelling) return content;
  const { from, to } = spelling;
  const escaped = from.replace(/[.*+?^$()|[\]{}\\]/g, "\\$&");
  const pattern = new RegExp(
    "(^|[^\\p{L}\\p{M}\\p{N}_])(" + escaped + ")(?![\\p{L}\\p{M}\\p{N}_])",
    "giu"
  );
  const ranges: number[] = [];
  const text = content.text.replace(
    pattern,
    (match: string, prefix: string, word: string, index: number) => {
      const replacement =
        word === from
          ? to
          : word === from.toUpperCase()
            ? to.toUpperCase()
            : word === from[0]!.toUpperCase() + from.slice(1)
              ? to[0]!.toUpperCase() + to.slice(1)
              : undefined;
      if (!replacement) return match;
      ranges.push([...content.text.slice(0, index + prefix.length)].length);
      return prefix + replacement;
    }
  );
  if (!ranges.length) return content;
  const before = [...from].length;
  const after = [...to].length;
  const offset = (pos: number) => {
    let result = pos;
    for (const start of ranges) {
      if (pos <= start) break;
      result +=
        pos >= start + before
          ? after - before
          : Math.min(pos - start, after) - (pos - start);
    }
    return result;
  };
  return {
    ...content,
    text,
    annotations: content.annotations.map((a) =>
      a.type === "pause"
        ? { ...a, at: offset(a.at) }
        : { ...a, start: offset(a.start), end: offset(a.end) }
    )
  };
}
