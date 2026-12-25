import { maxBytes, parseXml } from "../../lexicon-studio/extract";

const officeFormat = (name: string) =>
  /\.docx$/i.test(name) ? "Word" : /\.pages$/i.test(name) ? "Pages" : undefined;
type Block = { text: string; depth?: number } | { rows: string[][] };
const escapeText = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/\r?\n|\u2028/g, "<br>");

// Produce only the headings, lists and tables understood by the shared parser.
// Document content is always text, never markup or a resource URL.
function normalize(name: string, blocks: Block[]) {
  let title = name.replace(/\.(?:docx|pages)$/i, "");
  const parts: string[] = [];
  let inGroups = false;
  let inMeaning = false;
  let pendingGroup = "";
  let total = 0;
  function append(html: string) {
    total += html.length;
    if (total > 4000000 || parts.length >= 12000)
      throw new RangeError("document");
    parts.push(html);
  }
  function flushGroup() {
    if (pendingGroup) append("<li>" + escapeText(pendingGroup) + "</li>");
    pendingGroup = "";
  }
  for (const block of blocks) {
    if ("rows" in block) {
      flushGroup();
      append("<table>");
      for (const row of block.rows)
        append(
          "<tr>" +
            row.map((cell) => "<td>" + escapeText(cell) + "</td>").join("") +
            "</tr>"
        );
      append("</table>");
      continue;
    }
    const text = block.text.trim();
    if (!text) continue;
    if (
      !parts.length &&
      /^(?:智能)?词条\s*.+(?:信息汇总|资料汇总|信息整理)$/u.test(text)
    ) {
      title = text;
      continue;
    }
    let depth = block.depth;
    if (/^[一二三四五六七八九十]+[、.]/u.test(text)) {
      depth = 1;
      inMeaning = false;
    } else if (/^(?:\[|【|词义\s*)\d{1,3}(?:\]|】|\b)/u.test(text)) {
      depth = 2;
      inMeaning = true;
    } else if (/^[（(][一二三四五六七八九十]+[)）]/u.test(text)) {
      depth = inMeaning ? 3 : 2;
    } else if (/^(?:语义区间|语义分组|词义列表|词义目录)$/u.test(text))
      depth = 2;
    else if (inMeaning && depth) depth = Math.max(3, depth);
    if (depth) {
      inGroups = /语义区间|语义分组/u.test(text) && !text.includes("词义列表");
      flushGroup();
      append("<h" + depth + ">" + escapeText(text) + "</h" + depth + ">");
    } else if (inGroups) {
      if (pendingGroup && /^[a-z]/i.test(text)) {
        append(
          "<li>" +
            escapeText(pendingGroup) +
            "<br>" +
            escapeText(text) +
            "</li>"
        );
        pendingGroup = "";
      } else {
        flushGroup();
        if (!/[\n\u2028]/u.test(text) && /[—–]/u.test(text))
          pendingGroup = text;
        else append("<li>" + escapeText(text) + "</li>");
      }
    } else append("<p>" + escapeText(text) + "</p>");
  }
  flushGroup();
  if (!parts.length) throw new Error("format");
  return { title, body_html: parts.join("") };
}

function child(node: Element, name: string) {
  return Array.from(node.children).find((c) => c.localName === name);
}
function attr(node: Element | undefined, name: string) {
  return (
    node?.getAttributeNS(node.namespaceURI, name) ??
    node?.getAttribute("w:" + name) ??
    ""
  );
}
function paragraph(node: Element) {
  let text = "";
  for (const el of node.getElementsByTagNameNS("*", "*")) {
    if (el.localName === "t") text += el.textContent ?? "";
    if (el.localName === "br" || el.localName === "cr") text += "\n";
    if (el.localName === "tab") text += " ";
  }
  return text;
}
function wordTable(table: Element) {
  const rows: string[][] = [];
  let previous = new Map<number, string>();
  for (const tr of table.children) {
    if (tr.localName !== "tr") continue;
    const row: string[] = [];
    const merges = new Map<number, string>();
    for (const tc of tr.children) {
      if (tc.localName !== "tc") continue;
      const props = child(tc, "tcPr");
      const width = Number(attr(props && child(props, "gridSpan"), "val") || 1);
      if (
        !Number.isInteger(width) ||
        width < 1 ||
        row.length + width > 80 ||
        rows.length >= 2000
      )
        throw new RangeError("table");
      const merge = props && child(props, "vMerge");
      const value =
        merge && attr(merge, "val") !== "restart"
          ? previous.get(row.length)
          : Array.from(tc.children)
              .filter((el) => el.localName === "p")
              .map(paragraph)
              .join("\n");
      if (value === undefined) throw new Error("format");
      for (let i = 0; i < width; i++) {
        if (merge) merges.set(row.length, value);
        row.push(value);
      }
    }
    rows.push(row);
    previous = merges;
  }
  return rows;
}
async function wordBlocks(bytes: Uint8Array) {
  const { unzipSync } = await import("fflate");
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (entry.name !== "word/document.xml") return false;
      if (entry.originalSize > maxBytes) throw new RangeError("word");
      return true;
    }
  });
  const xml = files["word/document.xml"];
  if (!xml) throw new Error("format");
  const body = child(parseXml(xml).documentElement, "body");
  if (!body) throw new Error("format");
  const blocks: Block[] = [];
  for (const el of body.children) {
    if (el.localName === "tbl") blocks.push({ rows: wordTable(el) });
    if (el.localName !== "p") continue;
    const props = child(el, "pPr");
    const style = attr(props && child(props, "pStyle"), "val");
    const outline = attr(props && child(props, "outlineLvl"), "val");
    const depth = Number(
      style.match(/^(?:heading|标题)\s*([1-6])$/i)?.[1] ??
        (/^[0-5]$/.test(outline) ? Number(outline) + 1 : 0)
    );
    blocks.push({ text: paragraph(el), depth });
  }
  return blocks;
}

async function pagesBlocks(bytes: Uint8Array) {
  const {
    openIWork,
    bodyStorageFromPages,
    fieldAllBytes,
    fieldMessages,
    fieldVarint,
    deref,
    TYPE,
    tableInfoToRows
  } = await import("@mdgate/iwork-common");
  const archive = openIWork(bytes, "pages");
  const body = bodyStorageFromPages(archive);
  if (!body) throw new Error("format");
  // In a TSWP storage, field 3 holds text and field 9 indexes inline
  // attachments by UTF-16 offset. Archive object order is not reading order.
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const text = fieldAllBytes(body, 3)
    .map((chunk) => decoder.decode(chunk))
    .join("");
  const attachments = new Map<number, string[][]>();
  for (const index of fieldMessages(body, 9)) {
    for (const entry of fieldMessages(index, 1)) {
      const offset = fieldVarint(entry, 1);
      const ref = deref(archive, entry, 2);
      if (offset === undefined || !ref) continue;
      const item =
        ref.type === TYPE.TSWP_DRAWABLE_ATTACHMENT
          ? deref(archive, ref.fields, 1)
          : ref;
      if (
        !item ||
        !(
          item.type === TYPE.TST_TABLE_INFO ||
          item.type === TYPE.TST_WP_TABLE_INFO
        )
      )
        continue;
      if (text[offset] !== "\ufffc" || attachments.has(offset))
        throw new Error("format");
      const model = deref(archive, item.fields, 2);
      if (
        model &&
        ((fieldVarint(model.fields, 6) ?? 0) > 2000 ||
          (fieldVarint(model.fields, 7) ?? 0) > 80)
      )
        throw new RangeError("table");
      const rows = tableInfoToRows(archive, item.fields);
      if (!rows.length) throw new Error("format");
      attachments.set(offset, rows);
    }
  }
  const blocks: Block[] = [];
  let start = 0;
  for (const match of text.matchAll(/[\n\r\ufffc]/gu)) {
    const offset = match.index;
    if (start < offset) blocks.push({ text: text.slice(start, offset) });
    const rows = attachments.get(offset);
    if (rows) blocks.push({ rows });
    start = offset + 1;
  }
  if (start < text.length) blocks.push({ text: text.slice(start) });
  return blocks;
}

export async function readOffice(name: string, bytes: Uint8Array) {
  if (!bytes.length || bytes.length > maxBytes) throw new RangeError("size");
  const format = officeFormat(name);
  if (!format) throw new Error("format");
  return normalize(
    name,
    format === "Word" ? await wordBlocks(bytes) : await pagesBlocks(bytes)
  );
}
