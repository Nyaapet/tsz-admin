import { cefrRank } from "@tsz/shared";
import type { DictationCandidate } from "@tsz/types";

export class CandidateFileError extends Error {
  constructor(readonly row?: number) {
    super(String(row));
  }
}

// 按 CSV 字段读到下一个分隔符，保留引号中的换行、逗号和双引号。
function records(text: string) {
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n?|\n|$)/y;
  const rows: string[][] = [];
  let row: string[] = [];
  while (field.lastIndex < text.length || row.length) {
    const match = field.exec(text);
    if (!match) throw new CandidateFileError(rows.length + 1);
    row.push(match[1]?.replaceAll('""', '"') ?? match[2]!);
    if (match[3] !== ",") {
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    }
  }
  return rows;
}

const columns = [
  "编号",
  "词条ID",
  "当前发布ID",
  "词义ID",
  "例句ID",
  "口音",
  "等级",
  "朗读正文",
  "答案"
];
const uuid =
  /^(?!00000000-0000-0000-0000-000000000000$)[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function parseCandidates(text: string): DictationCandidate[] {
  const [header, ...rows] = records(text.replace(/^\uFEFF/, ""));
  if (
    !header ||
    !rows.length ||
    columns.some((name) => !header.includes(name)) ||
    new Set(header).size !== header.length
  ) {
    throw new CandidateFileError(1);
  }
  const seen = new Set<string>();
  const variants = new Set<string>();
  const validText = (text: string, max: number) =>
    text === text.trim() &&
    !/\p{Cc}/u.test(text) &&
    Array.from(text).length <= max;
  return rows.map((row, index) => {
    const get = (name: string) => row[header.indexOf(name)]!;
    if (row.length !== header.length) throw new CandidateFileError(index + 2);
    const source_id = get("编号");
    const sentence = get("朗读正文");
    const answer = get("答案");
    const accent = get("口音");
    const variant = get("例句ID").toLowerCase() + accent;
    if (
      variants.has(variant) ||
      !validText(source_id, 100) ||
      !validText(sentence, 1000) ||
      !validText(answer, 200) ||
      !sentence.toLowerCase().includes(answer.toLowerCase()) ||
      cefrRank(get("等级")) === undefined ||
      columns.some(
        (name) =>
          !get(name).trim() || (name.endsWith("ID") && !uuid.test(get(name)))
      ) ||
      seen.has(source_id) ||
      (accent !== "uk" && accent !== "us")
    ) {
      throw new CandidateFileError(index + 2);
    }
    seen.add(source_id);
    variants.add(variant);
    return {
      source_id,
      entry_id: get("词条ID"),
      publication_id: get("当前发布ID"),
      meaning_id: get("词义ID"),
      sentence_id: get("例句ID"),
      accent,
      min_level: get("等级"),
      sentence,
      answer
    };
  });
}
