import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import type { NextDefinition, PronunciationStyle } from "@tsz/types";
import type { RelationType } from "@/features/dictionary/word-creation-v3/presentation";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
export type Source = {
  path: string;
  anchor: string;
  row: number;
  cells?: string[];
};
type Kind =
  "content" | "reference" | "excluded" | "unknown" | "image" | "heading";
export type Block = {
  path: string;
  anchor: string;
  section: string;
  number?: string;
  kind: Kind;
  text: string;
  rows?: string[][];
};
export type Reading = {
  pos: string;
  type: string;
  spelling: string;
  style: PronunciationStyle;
  ipa: string;
  actual: string;
  source: Source;
};
export type ImportedMeaning = {
  number: string;
  label: string;
  pos: string;
  sub: string;
  level: string;
  group: string;
  depends?: boolean;
  source: Source;
  definitions: {
    lang: string;
    level: string;
    style: NextDefinition["style"];
    text: string;
    source: Source;
  }[];
  equivalents: { word: string; score: string; usage: string; source: Source }[];
  examples: {
    text: string;
    translation: string;
    level: string;
    source: Source;
  }[];
  relations: {
    kind: RelationType;
    word: string;
    gloss: string;
    score: string;
    source: Source;
  }[];
};
export type YuqueDocument = {
  title: string;
  headword: string;
  forms: Reading[];
  groups: {
    zh: string;
    en: string;
    subZh: string;
    subEn: string;
    source: Source;
  }[];
  meanings: ImportedMeaning[];
  blocks: Block[];
  warnings: Source[];
};

function attr(el: Element, key: string) {
  return el.attrs.find((a) => a.name === key)?.value ?? "";
}
function elements(node: Node, tags: string[], depth = 0): Element[] {
  if (depth > 80) throw new RangeError("depth");
  if ("tagName" in node) {
    if (
      [
        "script",
        "style",
        "template",
        "iframe",
        "object",
        "svg",
        "noscript"
      ].includes(node.tagName)
    )
      return [];
    if (tags.includes(node.tagName)) return [node];
  }
  return "childNodes" in node
    ? node.childNodes.flatMap((n) => elements(n, tags, depth + 1))
    : [];
}
function read(n: Node, depth = 0): string {
  if (depth > 80) throw new RangeError("depth");
  if ("value" in n) return n.value;
  if ("tagName" in n) {
    if (n.tagName === "br") return "\n";
    if (
      [
        "script",
        "style",
        "template",
        "svg",
        "noscript",
        "iframe",
        "object"
      ].includes(n.tagName)
    )
      return "";
  }
  return "childNodes" in n
    ? n.childNodes.map((c) => read(c, depth + 1)).join("") +
        ("tagName" in n && n.tagName === "p" ? "\n" : "")
    : "";
}
const clean = (text: string) =>
  text
    .replace(/[\u200b\ufeff]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
function grid(table: Element, budget: { cells: number; chars: number }) {
  const rows: string[][] = [];
  const trs = elements(table, ["tr"]);
  if (trs.length > 2000) throw new RangeError("rows");
  trs.forEach((tr, y) => {
    const line = (rows[y] ??= []);
    let x = 0;
    for (const cell of elements(tr, ["td", "th"])) {
      while (x in line) x++;
      const w = Number(attr(cell, "colspan") || 1),
        h = Number(attr(cell, "rowspan") || 1);
      if (
        !Number.isSafeInteger(w) ||
        !Number.isSafeInteger(h) ||
        w < 1 ||
        h < 1 ||
        x + w > 80 ||
        h + y > trs.length
      )
        throw new RangeError("span");
      const value = clean(read(cell));
      budget.cells -= w * h;
      budget.chars -= w * h * value.length;
      if (budget.cells < 0 || budget.chars < 0) throw new RangeError("size");
      for (let i = y; i < y + h; i++) {
        const r = (rows[i] ??= []);
        for (let j = x; j < x + w; j++) {
          if (j in r) throw new RangeError("overlap");
          r[j] = value;
        }
      }
      x += w;
    }
  });
  return rows.filter((row) => row.some(Boolean));
}
const normalizeNumber = (n: string) => String(Number(n)).padStart(2, "0");
const source = (b: Block, row = 0): Source => ({
  path: b.path,
  anchor: b.anchor,
  cells: row ? b.rows?.[row - 1] : [b.text],
  row
});
function parseFormTable(doc: YuqueDocument, b: Block, rows: string[][]) {
  const idx = rows.findIndex(
    (row) =>
      row.includes("拼写") &&
      (row.includes("字典音标") || row.includes("词典音标"))
  );
  if (idx < 0) return false;
  const header = rows[idx]!;
  const first = header.indexOf("拼写");
  if (
    first < 2 ||
    header.lastIndexOf("拼写") !== first ||
    !header.includes("实际发音")
  )
    return false;
  if (!rows.slice(0, idx).some((r) => r[first] === "英美通用")) {
    doc.warnings.push(source(b, 1));
    return false;
  }
  for (const [n, r] of rows.slice(idx + 1).entries()) {
    const origin = source(b, idx + 2 + n);
    const label = r[header.indexOf("读法")] || "";
    const spelling = r[first] ?? "";
    const style =
      label === "强读"
        ? "strong"
        : label === "弱读"
          ? "weak"
          : label === "普通"
            ? "normal"
            : !label || label === "原读" || label === "词典读法"
              ? "citation"
              : undefined;
    if (!style || !spelling || !r[first - 2] || !r[first - 1]) {
      doc.warnings.push(origin);
      continue;
    }
    doc.forms.push({
      pos: r[first - 2]!,
      type: r[first - 1]!,
      spelling,
      style,
      ipa: r[header.findIndex((v) => /^(字典|词典)音标$/u.test(v))] ?? "",
      actual: r[header.indexOf("实际发音")] ?? "",
      source: origin
    });
  }
  return true;
}
function parseRows(
  doc: YuqueDocument,
  b: Block,
  meaning: ImportedMeaning | undefined
) {
  const rows = b.rows!;
  const h = rows[0] ?? [];
  const has = (...labels: string[]) => labels.some((k) => h.includes(k));
  if (
    has("不收录的原因", "不收录原因", "排除原因") ||
    /不收录|排除项/u.test(b.path)
  )
    return "excluded";
  if (
    has(
      "比较维度",
      "所属词义",
      "使用特点",
      "释义重点",
      "表达特点",
      "来源及处理方式"
    )
  )
    return "reference";
  if (parseFormTable(doc, b, rows)) return "content";
  if (!meaning) return "unknown";
  if (
    rows.some((r) => r[0] === "词义等级") &&
    rows.some((r) => r[0] === "细分词性")
  ) {
    for (const [i, [k, v]] of rows.entries()) {
      if (!v) continue;
      const field =
        k === "词义等级"
          ? "level"
          : k === "语义区间"
            ? "group"
            : k === "细分词性"
              ? "sub"
              : undefined;
      if (field) {
        if (meaning[field] && meaning[field] !== v)
          doc.warnings.push(source(b, i + 1));
        else meaning[field] = v;
      }
      if (k === "依赖语境" && ["是", "否"].includes(v)) {
        if (meaning.depends !== undefined && meaning.depends !== (v === "是"))
          doc.warnings.push(source(b, i + 1));
        else meaning.depends = v === "是";
      }
    }
    return "content";
  }
  const defs = has("语言") && has("释义语句", "释义正文");
  const equivalents = has("中文译词", "译词") && has("常见度");
  const examples =
    (has("英文例句", "例句原文") ||
      (has("英文表达") && /分级例句/u.test(b.path))) &&
    has("中文译文", "自然的中文译文", "例句译文");
  const kind = has("近义词", "近义词或短语")
    ? "synonym"
    : has("派生词")
      ? "derivative"
      : has("反义词", "反义相关词")
        ? "antonym"
        : undefined;
  if (!defs && !equivalents && !examples && !kind)
    return has(
      "英文表达",
      "英文形式",
      "单词",
      "英文术语",
      "英文结构",
      "构词关联词",
      "相关词汇",
      "英文词汇或表达"
    )
      ? "reference"
      : "unknown";
  for (const [i, row] of rows.slice(1).entries()) {
    const src = source(b, i + 2);
    const col = (...labels: string[]) =>
      row[h.findIndex((v) => labels.includes(v))] ?? "";
    if (defs) {
      const lang = col("语言").toLowerCase();
      const style = col("释义方式", "方式"),
        text = col("释义语句", "释义正文");
      if (
        !text ||
        !["分析", "整句", "definition", "sentence"].includes(style)
      ) {
        doc.warnings.push(src);
        continue;
      }
      meaning.definitions.push({
        lang: ["中文", "中", "zh", "zh-hans", "简体中文"].includes(lang)
          ? "zh-Hans"
          : ["英文", "英", "en", "英语"].includes(lang)
            ? "en"
            : lang === "en-us"
              ? "en-US"
              : lang === "en-gb"
                ? "en-GB"
                : lang,
        level: col("难度", "等级"),
        style:
          style === "整句" || style === "sentence" ? "sentence" : "definition",
        text,
        source: src
      });
    } else if (equivalents) {
      meaning.equivalents.push({
        word: col("中文译词", "译词"),
        score: col("常见度"),
        usage: col("适用场景"),
        source: src
      });
    } else if (examples) {
      meaning.examples.push({
        text: col("英文例句", "例句原文", "英文表达"),
        translation: col("中文译文", "自然的中文译文", "例句译文"),
        level: col("例句等级", "等级", "难度"),
        source: src
      });
    } else if (kind) {
      meaning.relations.push({
        kind,
        word: col("派生词", "近义词", "近义词或短语", "反义词", "反义相关词"),
        gloss: col("中文译词", "中文释义"),
        score: col("关联度", "相似度", "差异度"),
        source: src
      });
    }
  }
  return "content";
}

// Parse as data only. parse5 has no live DOM, network, script or image loader.
export function parseDocument({
  title,
  body_html
}: {
  title: string;
  body_html: string;
}): YuqueDocument {
  if (!title.trim() || !body_html || body_html.length > 4000000)
    throw new Error("format");
  const root = parseFragment(body_html);
  const doc: YuqueDocument = {
    title,
    headword: "",
    forms: [],
    groups: [],
    meanings: [],
    blocks: [],
    warnings: []
  };
  const byId = new Map<string, ImportedMeaning>();
  const duplicates = new Set<string>();
  const budget = { cells: 60000, chars: 3000000 };
  const headings: { label: string; anchor: string; number?: string }[] = [];
  const items = elements(root, [
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "table",
    "li",
    "p",
    "img"
  ]);
  if (items.length > 12000) throw new RangeError("blocks");
  for (const item of items) {
    const heading = /^h[1-6]$/u.test(item.tagName);
    const text = item.tagName === "table" ? "" : read(item).trim();
    const anchor = attr(item, "id");
    if (heading) {
      const depth = Number(item.tagName[1]);
      headings.length = depth - 1;
      const id = clean(text).match(
        /^(?:\[|【|词义\s*)(\d{1,3})(?:\]|】|\b)/u
      )?.[1];
      headings.push({
        label: clean(text).slice(0, 240),
        anchor,
        number: id ? normalizeNumber(id) : undefined
      });
    }
    const path = headings
      .filter(Boolean)
      .map((h) => h.label)
      .join(" / ");
    const section = headings.at(-1)?.label ?? title;
    const number = headings
      .slice()
      .reverse()
      .find((h) => !!h?.number)?.number;
    const rows = item.tagName === "table" ? grid(item, budget) : undefined;
    const block: Block = {
      path: path || title,
      section,
      anchor: anchor || headings.at(-1)?.anchor || "",
      number,
      kind: heading ? "heading" : "reference",
      text: rows ? rows.map((r) => r.join(" | ")).join("\n") : text,
      ...(rows ? { rows } : {})
    };
    if (text || rows) doc.blocks.push(block);
    for (const img of elements(item, ["img"]))
      doc.blocks.push({
        ...block,
        anchor: attr(img, "id") || block.anchor,
        kind: "image",
        text: "[图片]",
        rows: undefined
      });
    if (/不收录|排除项/u.test(path) && !heading) {
      block.kind = "excluded";
      continue;
    }
    if (item.tagName === "li" && /语义区间|语义分组/u.test(section)) {
      const [zhLine, enLine] = text.split(/\n+/u).map(clean);
      const [zh, subZh = ""] = (zhLine ?? "").split(/\s*[—–]{1,2}\s*/u);
      const [en, subEn = ""] = (enLine ?? "").split(/\s+[—–-]{1,2}\s+/u);
      if (zh && en) {
        doc.groups.push({ zh, en, subZh, subEn, source: source(block) });
        block.kind = "content";
      } else doc.warnings.push(source(block));
    }
    const h = rows?.[0];
    if (rows && h?.includes("编号") && h.includes("具体词义")) {
      block.kind = "content";
      for (const [i, row] of rows.slice(1).entries()) {
        const col = (k: string) => row[h.indexOf(k)] ?? "";
        const origin = source(block, i + 2);
        const id = col("编号");
        const num = normalizeNumber(id);
        if (byId.has(num)) duplicates.add(num);
        if (!/^\d{1,3}$/u.test(id) || byId.has(num) || !col("具体词义")) {
          doc.warnings.push(origin);
          continue;
        }
        byId.set(num, {
          number: num,
          label: col("具体词义"),
          pos: col("词性"),
          sub: col("细分词性"),
          level: col("词义等级"),
          group: col("语义区间"),
          depends:
            col("依赖语境") === "是"
              ? true
              : col("依赖语境") === "否"
                ? false
                : undefined,
          source: origin,
          definitions: [],
          equivalents: [],
          relations: [],
          examples: []
        });
      }
    }
  }
  for (const id of duplicates) byId.delete(id);
  doc.meanings = [...byId.values()];
  const invalidPaths = new Set<string>();
  const labelKey = (value: string) =>
    value
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s·。]/gu, "");

  for (const b of doc.blocks) {
    if (
      b.number &&
      [...invalidPaths].some(
        (path) => b.path === path || b.path.startsWith(path + " / ")
      )
    ) {
      if (b.rows) b.kind = "unknown";
      continue;
    }
    const meaning = b.number ? byId.get(b.number) : undefined;
    if (meaning && b.kind === "heading") {
      const pos = b.text.match(
        /^(?:\[|【|词义\s*)\d{1,3}(?:\]|】|\b)\s*([a-z]+\.?)/iu
      )?.[1];
      if (pos) {
        const name = clean(b.text).replace(
          /^(?:\[|【|词义\s*)\d{1,3}(?:\]|】|\b)\s*[a-z]+\.?\s*/iu,
          ""
        );
        if (name && labelKey(name) !== labelKey(meaning.label)) {
          doc.warnings.push(source(b));
          invalidPaths.add(b.path);
          continue;
        }
        if (!meaning.pos) meaning.pos = pos.toLowerCase();
      }
    }
    if (b.rows && b.kind !== "content" && b.kind !== "excluded")
      b.kind = parseRows(doc, b, meaning);
  }
  // Bound the size of the editable diff as well as the HTML and table grids.
  const candidates = doc.meanings.reduce(
    (n, s) =>
      n +
      1 +
      s.definitions.length +
      s.equivalents.length +
      s.examples.length +
      s.relations.length,
    0
  );
  if (doc.forms.length > 200 || doc.groups.length > 500 || candidates > 2000)
    throw new RangeError("candidates");
  const head = title.match(
    /(?:智能)?词条\s*[「“"]?(.+?)[」”"]?\s*(?:信息汇总|资料汇总|信息整理|$)/u
  )?.[1];
  doc.headword =
    head || doc.forms.find((f) => f.type === "原形")?.spelling || "";
  if (!doc.blocks.some((b) => b.text && b.kind !== "image"))
    throw new Error("format");
  return doc;
}
