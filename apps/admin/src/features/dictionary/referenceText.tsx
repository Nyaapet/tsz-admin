import type { ReactNode } from "react";
import type { SentenceSourceRangeV3 } from "@tsz/types";

/** 片段下标是码点：直接 slice 字符串会把代理对切坏。 */
export function highlightReferenceSegments(
  text: string,
  ranges: readonly SentenceSourceRangeV3[]
): ReactNode {
  const points = Array.from(text);
  const segments = [...ranges].sort((left, right) => left.start - right.start);
  const parts: ReactNode[] = [];
  let cursor = 0;
  segments.forEach((segment, index) => {
    const start = Math.max(cursor, Math.min(segment.start, points.length));
    const end = Math.max(start, Math.min(segment.end, points.length));
    if (start > cursor) {
      parts.push(points.slice(cursor, start).join(""));
    }
    parts.push(
      <mark key={`${segment.start}-${index}`}>
        {points.slice(start, end).join("") || segment.surface}
      </mark>
    );
    cursor = end;
  });
  if (cursor < points.length) parts.push(points.slice(cursor).join(""));
  return parts.length > 0 ? parts : text;
}
