import type { InspectionKind } from "./entryInspection";
import type { EntryState } from "@tsz/api-client";
import type { NextEntrySummary } from "@tsz/types";
import type { Turn } from "./model";

export type EntryTarget = Pick<
  NextEntrySummary,
  | "id"
  | "headword"
  | "revision"
  | "target_language"
  | "kind"
  | "gloss"
  | "part_of_speech"
> & { referenceVersion?: number };
export type StatusIntent = {
  inspect?: InspectionKind;
  versions?: number[];
  versionRoles?: { role: "draft" | "published"; version: number }[];
  word?: string;
  version?: number;
  all?: boolean;
  follow?: boolean;
  details?: boolean;
  choose?: boolean;
  words?: string[];
};

// Keep status requests separate from instructions to generate or edit material.
export function statusIntent(input: string): StatusIntent | undefined {
  const q = input
    .trim()
    .replace(/[?？。!！]+$/u, "")
    .trim();
  if (!q || q.length > 200 || /[\r\n]/.test(q)) return;
  if (
    /^(?:那|那么)?(?:现在|现在怎么样|这版|我刚改的这版|刚才那版|最新版本|最新的|它|这个|这条|这个词条)呢$/.test(
      q
    )
  )
    return { follow: true };
  if (
    /(?:翻译|例句|造句|写一|生成|解释.{0,6}意思|什么意思|如何发布|怎么发布|怎么判断|如何判断|帮我发布|请发布|直接发布|(?:把|将).*(?:发布|归档|上线)$)/.test(
      q
    )
  )
    return;
  const details =
    /(?:能否|可否|能不能|不能|能|可以|可不可以)发布|发布(?:失败|检查)|为什么|怎么没|差异|区别|改了什么/.test(
      q
    );
  const publication =
    /发布(?:了|过|没|吗|嘛|状态|的版本|的是|的修改|的改动|的变化|$)|[已未]发布|发了没|(?:上线|生效|归档)(?:了|没|吗|过|状态|的是|$)/;
  const state =
    /(?:词条|词|什么|当前|现在|的|查询|查|看)状态|^[\w '-]+\s*状态$/;
  const revision =
    /哪(?:一)?版(?:在用|在线)|草稿上了吗|(?:线上|当前|生效|发布|最新|现在)的?版本(?:是|号|多少|$)/;
  if (!publication.test(q) && !state.test(q) && !revision.test(q)) return;
  if (/^(?:发布|上线|归档|生效)$/.test(q)) return;
  const quoted = Array.from(q.matchAll(/[“「"《]([^”」"》]+)[”」"》]/gu), (m) =>
    m[1]!.trim()
  );
  const plain = q
    .replace(/\bv\s*\d+\b/gi, " ")
    .match(
      /[\p{Script=Latin}][\p{Script=Latin}\p{M}0-9'’.\-]*(?: +[\p{Script=Latin}][\p{Script=Latin}\p{M}0-9'’.\-]*)*/gu
    );
  const names = quoted.length > 1 ? quoted : (plain ?? []);
  if (names.length > 1) {
    if (!/(?:、|和|与|以及|,|，)/.test(q)) return { choose: true };
    const words = [...new Set(names.map((name) => name.toLowerCase()))];
    return words.length === 1
      ? { word: words[0] }
      : { words, ...(details ? { details } : {}) };
  }
  const word = quoted[0] ?? plain?.[0];
  const version = q.match(/(?:v\s*|第)(\d+)/i)?.[1];
  return {
    ...(word ? { word: word.trim() } : {}),
    ...(version ? { version: Number(version) } : {}),
    ...(!word && /这些|这几个|全部|所有|都发布/.test(q) ? { all: true } : {}),
    ...(details ? { details: true } : {})
  };
}

type Publication = Pick<
  EntryState,
  "status" | "current" | "revision" | "has_unpublished_changes"
>;
export function publicationResult(row?: Publication) {
  if (!row) return "missing";
  if (row.status === "archived") return "archived";
  if (row.status === "draft") return row.current ? "unknown" : "draft";
  if (!row.current || row.current.revision > row.revision) return "unknown";
  if (row.current.revision !== row.revision)
    return row.has_unpublished_changes ? "newDraft" : "unknown";
  return row.has_unpublished_changes ? "changed" : "live";
}

export function uniqueEntry<T extends { headword: string }>(
  word: string,
  rows: T[],
  total: number
) {
  if (rows.length !== total) return;
  const exact = rows.filter(
    (row) => row.headword.trim().toLowerCase() === word.trim().toLowerCase()
  );
  return exact.length === 1 ? exact[0] : undefined;
}

export function entryLabel(name: string) {
  const match = /^(.+) · v(\d+)$/.exec(name);
  if (!match || !Number.isSafeInteger(Number(match[2])) || Number(match[2]) < 1)
    return;
  return { word: match[1]!, version: Number(match[2]) };
}

// Display marker only. Lookup identities never travel inside studio documents.
export const statusSource = "智能词库 · 状态查询";
export function isStatusTurn(turn: Turn) {
  return (
    turn.mode === "chat" &&
    !turn.runId &&
    turn.sources.length <= 9 &&
    turn.sources[0] === statusSource
  );
}

type Translate = ReturnType<typeof import("./messages").useStudioT>;
export function statusText(
  t: Translate,
  row: EntryState | undefined,
  compact = false
) {
  const values = { draft: row?.revision, live: row?.current?.revision };
  switch (publicationResult(row)) {
    case "live":
      return t(compact ? "statusCompactLive" : "statusLive", values);
    case "newDraft":
      return t(compact ? "statusCompactChanges" : "statusNewDraft", values);
    case "changed":
      return t(compact ? "statusCompactChanges" : "statusChanges", values);
    case "draft":
      return t(compact ? "statusCompactDraft" : "statusDraft", values);
    case "archived":
      return compact
        ? t("statusCompactArchived")
        : t("statusArchived") +
            (row?.current ? t("statusPrevious", values) : "");
    case "missing":
      return t("statusMissing");
    default:
      return t("statusUnknown");
  }
}

export function versionNotice(
  t: Translate,
  row: EntryState | undefined,
  version?: number
) {
  if (
    version &&
    row?.current &&
    row.current.revision > version &&
    publicationResult(row) !== "unknown"
  )
    return t("statusVersion", { version });
}

export function entryAnswer(
  t: Translate,
  targets: EntryTarget[],
  rows: EntryState[],
  intent: StatusIntent,
  time: string
) {
  const lines = targets.map((target) => {
    const row = rows.find((r) => r.entry_id === target.id);
    const label =
      targets.filter((other) => other.headword === target.headword).length > 1
        ? [
            target.headword,
            target.target_language,
            target.gloss || target.part_of_speech.join(", ")
          ]
            .filter(Boolean)
            .join(" · ")
        : target.headword;
    let answer = label + " " + statusText(t, row);
    if (
      row &&
      target.referenceVersion &&
      row.revision !== target.referenceVersion
    )
      answer +=
        " " + t("statusReferenced", { version: target.referenceVersion });
    const notice = versionNotice(t, row, intent.version);
    if (notice) answer += " " + notice;
    return answer;
  });
  if (intent.details) lines.push(t("statusDetails"));
  if (intent.follow) lines.push(t("statusSavedOnly"));
  lines.push(t("statusTime", { time: time }));
  return lines.join("\n");
}
