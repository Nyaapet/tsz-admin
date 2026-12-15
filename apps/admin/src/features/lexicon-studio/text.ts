// Match the schema's UTF-16 length limits without leaving half of a pair.
export function clipStudioText(value: string, limit: number) {
  return value.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "");
}
