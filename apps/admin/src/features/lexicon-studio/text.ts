// Match the schema's UTF-16 length limits without leaving half of a pair.
export function clipStudioText(value: string, limit: number) {
  return value.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}

// Strip one matching outer pair only. Apostrophes inside the spelling are data.
export function unquoteTerm(value: string) {
  const word = value.trim();
  return ["「」", "“”", '""', "''", "‘’", "《》"].some(
    (pair) => word.length >= 2 && word[0] === pair[0] && word.at(-1) === pair[1]
  )
    ? word.slice(1, -1).trim()
    : word;
}
