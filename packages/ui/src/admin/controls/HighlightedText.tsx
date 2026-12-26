import type { ReactNode } from "react";
import "./media.css";
export function createHighlightPattern(term?: string) {
  if (!term) return;
  return new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "iu");
}

/** 搜索词按字面量匹配。大列表可预先通过 createHighlightPattern 构造匹配器。 */
export function HighlightedText({
  children,
  query,
  className
}: {
  children: string;
  query?: string | RegExp;
  className?: string;
}) {
  const pattern =
    typeof query === "string" ? createHighlightPattern(query) : query;
  if (!pattern) return children;
  const matcher = new RegExp(
    pattern.source,
    pattern.global ? pattern.flags : pattern.flags + "g"
  );
  const result: ReactNode[] = [];
  let start = 0;
  for (const match of children.matchAll(matcher)) {
    if (!match[0]) continue;
    result.push(
      children.slice(start, match.index),
      <mark
        className={["ui-highlight", className].filter(Boolean).join(" ")}
        key={match.index}
      >
        {match[0]}
      </mark>
    );
    start = match.index + match[0].length;
  }
  result.push(children.slice(start));
  return <>{result}</>;
}
