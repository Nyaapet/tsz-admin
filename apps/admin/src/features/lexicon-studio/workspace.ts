import { clipStudioText } from "./text";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import {
  addVersion,
  freshThread,
  scopeOf,
  type Thread,
  type Template,
  type Studio,
  type VersionRef,
  type Turn
} from "./model";
import type { Draft } from "./useDesk";

export function templateGroups(templates: Template[]) {
  const groups = new Map<string, Template[]>();
  const series = new Map(
    templates
      .filter((t) => t.seriesId)
      .map((t) => [JSON.stringify([t.section, t.name]), t.seriesId!])
  );
  for (const item of templates) {
    const label = JSON.stringify([item.section, item.name]);
    const key = item.seriesId ?? series.get(label) ?? label;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return Array.from(groups.values(), (group) =>
    group.sort((a, b) => b.version - a.version)
  );
}
export function versionOf(v: Template, templates: Template[]): VersionRef {
  const { id, name, section, version } = v;
  const family = templates.filter(
    (item) => item.name === name && item.section === section
  );
  const seriesId =
    v.seriesId ??
    family.find((row) => row.seriesId)?.seriesId ??
    family.reduce(
      (first, row) => (first.version < row.version ? first : row),
      v
    ).id;
  return { id, name, version, section, seriesId };
}
export function currentTemplate(thread: Thread, templates: Template[]) {
  const matches = (v: Template) =>
    v.name === thread.name.trim() &&
    v.section === thread.section &&
    v.text === thread.rules.trim();
  return (
    templates.find((v) => v.id === thread.origin?.id && matches(v)) ??
    templates.find(matches)
  );
}
export function nextNumber(items: Template[]) {
  return items.reduce((n, t) => Math.max(n, t.highest ?? 0, t.version), 0) + 1;
}
function appendVersion(
  templates: Template[],
  name: string,
  section: Template["section"],
  text: string,
  id?: string
) {
  const [v] = addVersion(templates, name, section, text);
  const group = templates.filter(
    (r) => r.name === v!.name && r.section === section
  );
  const ref = versionOf(id ? { ...v!, id } : v!, templates);
  const next = {
    ...v!,
    id: id ?? v!.id,
    seriesId: ref.seriesId,
    version: nextNumber(group)
  };
  return [
    next,
    ...templates.map((t) =>
      group.includes(t) ? { ...t, seriesId: next.seriesId } : t
    )
  ];
}
export function saveVersion(data: Studio, id: string): Studio {
  const c = data.threads.find((t) => t.id === id);
  if (!c || currentTemplate(c, data.templates)) return data;
  const templates = appendVersion(data.templates, c.name, c.section, c.rules);
  const origin = versionOf(templates[0]!, templates);
  const turns = c.turns.map((turn) =>
    turn.mode === "preview" &&
    !turn.versionRef &&
    c.draftId &&
    turn.draftId === c.draftId &&
    turn.rules === c.rules
      ? { ...turn, versionRef: origin }
      : turn
  );
  return {
    ...data,
    format: 2,
    templates,
    threads: data.threads.map((row) =>
      row === c ? { ...c, origin, turns } : row
    )
  };
}
export function removeVersion(data: Studio, id: string): Studio {
  const old = data.templates.find((t) => t.id === id);
  if (!old) return data;
  const ref = versionOf(old, data.templates);
  return {
    ...data,
    format: 2,
    templates: data.templates
      .filter((t) => t.id !== id)
      .map((t) =>
        t.name === old.name && t.section === old.section
          ? {
              ...t,
              seriesId: ref.seriesId,
              highest: Math.max(
                old.highest ?? 0,
                old.version,
                t.highest ?? 0,
                t.version
              )
            }
          : t
      )
  };
}

export function branch(
  c: Thread,
  count: number,
  includeFixed: boolean,
  includeReferences: boolean,
  title: string
): Thread {
  const turns = c.turns.slice(0, count).map((r) => {
    if (scopeOf(r) !== "fixed" || includeFixed) return r;
    return {
      ...r,
      scope: "exclude" as const,
      remember: false,
      instruction: undefined
    };
  });
  return {
    ...freshThread(),
    title: clipStudioText(title.trim(), 100),
    section: c.section,
    rules: c.rules,
    name: c.name,
    graded: c.graded,
    origin: c.origin,
    draftId: newWordNodeId(),
    turns,
    references: includeReferences ? c.references : [],
    parent: { id: c.id, count: turns.length }
  };
}

export type SearchHit = {
  thread: Thread;
  index?: number;
  text: string;
  kind: "title" | "rules" | "source" | "history" | "activeDraft" | "reason";
};
export function excerpt(value: string, query: string) {
  const index = value.toLowerCase().indexOf(query.toLowerCase());
  if (index === -1) return;
  const start = Math.max(0, index - 16);
  return (
    (start ? "…" : "") +
    value.slice(start, start + 78).replace(/\s+/g, " ") +
    (value.length > start + 78 ? "…" : "")
  );
}
export function searchThreads(
  threads: Thread[],
  drafts: Record<string, Draft>,
  q: string
): SearchHit[] {
  const hits: SearchHit[] = [];
  for (const thread of threads) {
    const d = drafts[thread.id];
    function find(
      kind: SearchHit["kind"],
      values: (string | undefined)[],
      index?: number
    ) {
      for (const value of values) {
        const text = value && excerpt(value, q);
        if (text) {
          hits.push({ thread, index, text, kind });
          break;
        }
      }
    }
    find("title", [thread.title]);
    find("rules", [thread.name, thread.rules]);
    find(
      "source",
      thread.references.flatMap((r) => [r.name, r.text])
    );
    find("activeDraft", [d?.chat, d?.template, d?.terms]);
    find("reason", d?.trials?.map((r) => r.note) ?? []);
    thread.turns.forEach((r, index) =>
      find(
        "history",
        [
          r.instruction,
          r.question,
          r.answer,
          ...r.sources,
          ...(r.images ?? []).map((img) => img.name)
        ],
        index
      )
    );
  }
  return hits;
}

// Group contiguous replacements, keeping common lines unchanged.
export type Difference = { before: string[]; after: string[]; same: boolean };
export function compareLines(a: string, b: string): Difference[] {
  const left = a ? a.split("\n") : [],
    right = b ? b.split("\n") : [];
  const m = left.length,
    n = right.length;
  if (m * n > 400000) return [{ before: left, after: right, same: a === b }];
  const lengths = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      lengths[i]![j] =
        left[i] === right[j]
          ? 1 + lengths[i + 1]![j + 1]!
          : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
  const rows: Difference[] = [];
  let i = 0,
    j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && left[i] === right[j]) {
      rows.push({ before: [left[i++]!], after: [right[j++]!], same: true });
      continue;
    }
    const row: Difference = { before: [], after: [], same: false };
    while ((i < m || j < n) && left[i] !== right[j]) {
      if (i < m && (j === n || lengths[i + 1]![j]! >= lengths[i]![j + 1]!))
        row.before.push(left[i++]!);
      else row.after.push(right[j++]!);
    }
    for (let k = 0; k < Math.max(row.before.length, row.after.length); k++) {
      rows.push({
        before: row.before.slice(k, k + 1),
        after: row.after.slice(k, k + 1),
        same: false
      });
    }
  }
  return rows;
}
export function applyDiff(rows: Difference[], accepted: Set<number>) {
  return rows
    .flatMap((r, i) => (accepted.has(i) ? r.after : r.before))
    .join("\n");
}

export function changedThreads(base: Studio, local: Studio) {
  const originals = new Map(base.threads.map((c) => [c.id, c]));
  return local.threads.filter(
    (c) =>
      c !== originals.get(c.id) &&
      JSON.stringify(c) !== JSON.stringify(originals.get(c.id))
  );
}
export function conflictCopies(
  base: Studio,
  local: Studio,
  remote: Studio,
  suffix: string
) {
  let templates = remote.templates;
  const refs = new Map<string, VersionRef>();
  for (const v of [...local.templates].reverse()) {
    if (base.templates.some((t) => t.id === v.id)) continue;
    let match = templates.find(
      (t) => t.name === v.name && t.section === v.section && t.text === v.text
    );
    if (!match) {
      templates = appendVersion(
        templates,
        v.name,
        v.section,
        v.text,
        templates.some((t) => t.id === v.id) ? undefined : v.id
      );
      match = templates[0]!;
    }
    refs.set(v.id, versionOf(match, templates));
  }
  const mapRef = (ref?: VersionRef) => ref && (refs.get(ref.id) ?? ref);
  const pairs = changedThreads(base, local).map((source) => {
    const copy: Thread = {
      ...source,
      id: newWordNodeId(),
      title: clipStudioText(source.title, 70) + " · " + suffix,
      archived: false,
      pinned: false,
      origin: mapRef(source.origin),
      turns: source.turns.map((t): Turn => ({
        ...t,
        versionRef: mapRef(t.versionRef)
      }))
    };
    return { source, copy };
  });
  const library = [...remote.library];
  for (const item of local.library)
    if (
      ![...base.library, ...library].some(
        (r) => r.name === item.name && r.text === item.text
      )
    )
      library.push(item);
  return {
    pairs,
    data: {
      ...remote,
      format: 2 as const,
      threads: [...pairs.map((p) => p.copy), ...remote.threads],
      templates,
      library
    }
  };
}

// Link a local checkpoint to an acknowledged turn even if rating, pinned text
// or version metadata was edited before the debounced cloud save finished.
export function outstandingTurns(pending: Turn[], thread: Thread) {
  const delivered = new Map(
    thread.turns.filter((r) => r.runId).map((r) => [r.runId!, r])
  );
  return pending.filter((turn) => {
    if (!turn.runId) return !thread.turns.includes(turn);
    const saved = delivered.get(turn.runId);
    return (
      !saved ||
      saved.question !== turn.question ||
      saved.answer !== turn.answer ||
      saved.status !== turn.status
    );
  });
}
