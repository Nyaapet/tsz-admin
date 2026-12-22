// 来源标签不属于固定枚举。已知标签仅翻译展示，未知标签保留原文。
const labels = new Map<string, readonly [string, string]>([
  ["Received-Pronunciation", ["英式标准音", "英式標準音"]],
  ["General-American", ["通用美音", "通用美音"]],
  ["Canada", ["加拿大", "加拿大"]],
  ["UK", ["英国", "英國"]],
  ["US", ["美国", "美國"]],
  ["Australia", ["澳大利亚", "澳洲"]],
  ["Scotland", ["苏格兰", "蘇格蘭"]],
  ["New-Zealand", ["新西兰", "紐西蘭"]],
  ["Standard", ["标准音", "標準音"]],
  ["British", ["英式", "英式"]],
  ["Wales", ["威尔士", "威爾斯"]],
  ["Southern", ["南部", "南部"]],
  ["Northern-England", ["英格兰北部", "英格蘭北部"]],
  ["South-Asia", ["南亚", "南亞"]],
  ["cot-caught-merger", ["cot 与 caught 同音", "cot 與 caught 同音"]],
  ["plural", ["复数", "複數"]],
  ["singular", ["单数", "單數"]],
  ["objective", ["宾格", "受格"]],
  ["subjective", ["主格", "主格"]],
  ["possessive", ["所有格", "所有格"]],
  ["determiner", ["限定词", "限定詞"]],
  ["pronoun", ["代词", "代名詞"]],
  ["without-noun", ["独立使用", "獨立使用"]],
  ["reflexive", ["反身代词", "反身代名詞"]],
  ["third-person", ["第三人称", "第三人稱"]],
  ["first-person", ["第一人称", "第一人稱"]],
  ["second-person", ["第二人称", "第二人稱"]],
  ["past", ["过去式", "過去式"]],
  ["present", ["现在时", "現在式"]],
  ["past-participle", ["过去分词", "過去分詞"]],
  ["present-participle", ["现在分词", "現在分詞"]],
  ["participle", ["分词", "分詞"]],
  ["comparative", ["比较级", "比較級"]],
  ["superlative", ["最高级", "最高級"]],
  ["archaic", ["古语", "古語"]],
  ["obsolete", ["已废弃", "已廢棄"]],
  ["rare", ["罕用", "罕用"]],
  ["alternative", ["变体", "變體"]],
  ["informal", ["非正式", "非正式"]],
  ["nonstandard", ["非标准", "非標準"]],
  ["dialectal", ["方言", "方言"]]
]);

export function dictionaryTags(tags: readonly string[], locale: string) {
  if (!locale.startsWith("zh")) return tags.join(", ");
  const tense =
    tags.includes("participle") &&
    tags.includes("past") !== tags.includes("present")
      ? tags.includes("past")
        ? "past"
        : "present"
      : undefined;
  return tags
    .filter((tag) => tag !== tense)
    .map((tag) => {
      const key = tense && tag === "participle" ? `${tense}-participle` : tag;
      return labels.get(key)?.[locale === "zh-Hant" ? 1 : 0] ?? tag;
    })
    .join("、");
}
