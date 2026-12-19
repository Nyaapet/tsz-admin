import type { YuqueDocument } from "./parseDocument";
import { clipStudioText } from "../../lexicon-studio/text";
import type { Reference } from "../../lexicon-studio/model";

export interface YuqueLink {
  file?: File;
  youdao?: unknown;
  url: string;
  anchor: string;
  question: string;
}
export const yuqueCommand = /^\s*@yuque(?:\s+|$)/iu;

export function detectYuque(
  input: string
): YuqueLink | { error: "invalid" | "multiple" } | undefined {
  const links = new Map<string, string>();
  let invalid = false;
  const question = input
    .replace(yuqueCommand, "")
    .replace(
      /\[([^\]\n]*)\]\((https?:\/\/(?:www\.)?yuque\.com\/[^\s)]+)\)/giu,
      "$2"
    )
    .replace(
      /https?:\/\/(?:www\.)?yuque\.com(?=[:/])[^\s<>「」“”。，！？、；）)\]]+/giu,
      (value: string) => {
        const match = value.match(
          /^https:\/\/(?:www\.)?yuque\.com(\/[\w-]+\/[\w-]+\/[\w-]+)\/?(?:\?[^#]*)?(?:#([\w-]*))?$/iu
        );
        if (!match || value.length > 2048) {
          invalid = true;
          return "";
        }
        links.set("https://www.yuque.com" + match[1], match[2] ?? "");
        return "";
      }
    )
    .trim();
  if (invalid || (!links.size && yuqueCommand.test(input)))
    return { error: "invalid" };
  if (links.size > 1) return { error: "multiple" };
  const first = links.entries().next().value;
  if (first) return { url: first[0], anchor: first[1], question };
}
export function documentReferences(
  doc: YuqueDocument,
  anchor: string,
  question: string,
  limit: number,
  origin = "语雀"
): Reference[] {
  const target = anchor
    ? doc.blocks.find((b) => b.anchor === anchor)
    : undefined;
  const ids = new Set(
    [
      ...question.matchAll(
        /(?:第\s*|词义\s*|\[|\b)(\d{1,3})(?=\b|义|、|和|与|\])/gu
      )
    ]
      .map((m) => String(Number(m[1])).padStart(2, "0"))
      .filter((n) => doc.senses.some((s) => s.number === n))
  );
  const words = [
    "释义",
    "例句",
    "发音",
    "词形",
    "译词",
    "语义区间",
    "近义",
    "反义",
    "搭配",
    "区别",
    "比较"
  ].filter((w) => question.includes(w));
  const blocks = doc.blocks
    .filter((b) => b.kind !== "image" && b.kind !== "heading")
    .map((b) => {
      const hit =
        target &&
        (b === target ||
          b.path === target.path ||
          b.path.startsWith(target.path + " / "));
      const header = b.rows?.[0]?.join(" ") ?? "";
      const comparison =
        ids.size >= 2 &&
        header.includes("比较维度") &&
        [...ids].every((id) => header.includes(id));
      const score =
        (comparison ? 200 : 0) +
        (b.number && ids.has(b.number) ? 100 : 0) +
        (hit ? (ids.size ? 1 : 80) : 0) +
        words.filter(
          (w) => b.section.includes(w) || b.rows?.[0]?.join("").includes(w)
        ).length *
          20 +
        (b.rows?.[0]?.includes("具体词义") ? 5 : 0) +
        (b.kind === "content" ? 2 : 0);
      return { b, score };
    })
    .sort((a, b) => b.score - a.score);
  const first = blocks[0]?.b;
  if (!first || limit < 100) return [];
  const chosen: typeof blocks = [];
  if (ids.size > 1 && first.rows?.[0]?.includes("比较维度"))
    chosen.push(blocks[0]!);
  for (const id of ids) {
    const hit = blocks.find((v) => v.b.number === id && !chosen.includes(v));
    if (hit) chosen.push(hit);
  }
  const parts: string[] = [];
  let remaining = Math.min(limit, 12000);
  for (const { b } of [
    ...chosen,
    ...blocks.filter((v) => !chosen.includes(v))
  ]) {
    if (remaining < 100) break;
    const prefix = (b.kind === "excluded" ? "[排除项] " : "") + b.path + "\n";
    const text = prefix + b.text;
    const len = Math.min(
      remaining,
      ids.size > 1
        ? Math.min(
            2300,
            Math.max(100, Math.floor(limit / Math.max(chosen.length, 1)) - 2)
          )
        : 4500
    );
    const excerpt =
      text.length > len ? clipStudioText(text, len - 6) + "…（节选）" : text;
    parts.push(excerpt);
    remaining -= excerpt.length + 2;
  }
  if (!parts.length) return [];
  return [
    {
      name: clipStudioText(
        origin + " · " + doc.title + " · " + first.section,
        160
      ),
      text: parts.join("\n\n")
    }
  ];
}
