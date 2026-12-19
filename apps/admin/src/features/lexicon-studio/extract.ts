export const fileTypes = ".png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.txt,.md,.csv";
export const maxBytes = 10 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true });

export function parseXml(input: Uint8Array) {
  const text = decoder.decode(input);
  if (/<!DOCTYPE/i.test(text)) throw new Error("doctype");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("xml");
  return doc;
}

async function office(bytes: Uint8Array, word: boolean) {
  const { unzipSync } = await import("fflate");
  let size = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      if (
        !(word
          ? entry.name === "word/document.xml"
          : /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(entry.name))
      )
        return false;
      size += entry.originalSize;
      if (size > maxBytes) throw new RangeError();
      return true;
    }
  });
  if (word) {
    const doc = parseXml(files["word/document.xml"]!);
    return Array.from(
      doc.getElementsByTagNameNS("*", "p"),
      (p) => p.textContent
    ).join("\n");
  }
  const table = files["xl/sharedStrings.xml"];
  const strings = table
    ? Array.from(
        parseXml(table).getElementsByTagNameNS("*", "si"),
        (e) => e.textContent
      )
    : [];
  return Object.entries(files)
    .filter(([key]) => key.startsWith("xl/worksheets/"))
    .map(([key, data]) => {
      const sheet = parseXml(data);
      return Array.from(
        sheet.getElementsByTagNameNS("*", "row"),
        (row, index) => {
          const cells = Array.from(
            row.getElementsByTagNameNS("*", "c"),
            (c) => {
              const type = c.getAttribute("t");
              const v =
                c.getElementsByTagNameNS(
                  "*",
                  type === "inlineStr" ? "is" : "v"
                )[0]?.textContent ?? "";
              return type === "s" && v ? strings[Number(v)] : v;
            }
          );
          return (
            key.split("/").pop()?.replace(".xml", "") +
            " #" +
            (row.getAttribute("r") || index + 1) +
            " " +
            cells.join("\t")
          );
        }
      ).join("\n");
    })
    .join("\n");
}

async function pdf(data: Uint8Array) {
  const [lib, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")
  ]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  const task = lib.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 150) throw new RangeError();
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const text = (await page.getTextContent()).items
        .map((item) =>
          "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : ""
        )
        .join("")
        .trim();
      if (text) pages.push("[p." + i + "]\n" + text);
      page.cleanup();
    }
    return pages.join("\n");
  } finally {
    await task.destroy();
  }
}

export async function extract(file: File) {
  if (!file.size || file.size > maxBytes) throw new RangeError();
  const ext = file.name.toLowerCase().split(".").pop();
  let text: string;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "docx" || ext === "xlsx")
    text = await office(bytes, ext === "docx");
  else if (ext === "pdf") text = await pdf(bytes);
  else if (["md", "txt", "csv"].includes(ext ?? ""))
    text = decoder.decode(bytes);
  else throw new Error("unsupported");
  const clean = text.trim();
  if (!clean || clean.includes("\0")) throw new Error("empty");
  return clean;
}
