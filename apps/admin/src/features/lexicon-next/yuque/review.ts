import { decodeLocalFields, encodeLocalFields } from "../localMeaningFields";
import type { ImportRow, Panel, Decisions, ImportPlan } from "./merge";
import type { YuqueDocument, Reading } from "./parseDocument";
import { emptyFormEditor } from "../FormsStep";
import type { NextDraft } from "@tsz/types";

export type Edits = Record<string, Record<string, string>>;
export type ReviewView = {
  panel?: Panel;
  meaning?: string;
  filter: "all" | "pending" | "edited" | "ready";
  restrict?: string;
  auto: boolean;
  source?: string;
};
export const initialView: ReviewView = { filter: "all", auto: true };
export type UndoStep = {
  draft: NextDraft;
  bindings: Array<[string, { id: string; created: boolean }]>;
  count: number;
  panels?: Array<Panel | "warning">;
  time?: number;
  sentenceIds: string[];
};
export type Progress = {
  suggestions?: import("./aiReview").Suggestions;
  url: string;
  fileName?: string;
  digest: string;
  revision: number;
  anchor: string;
  edits: Edits;
  choices: Decisions;
  excluded: Panel[];
  view: ReviewView;
  bindings: UndoStep["bindings"];
  history: UndoStep[];
  snapshot: string;
};

// v1 keys survive reloads of a tab that started importing before the upgrade.
export function progressSections(sections: readonly string[]) {
  return sections.map((section) =>
    section === "meanings" ? "senses" : section
  );
}

export function encodeProgress(progress: Progress) {
  return JSON.stringify(mapProgress(progress, "write"));
}

function mapProgress(stored: Progress, direction: "read" | "write") {
  const read = direction === "read";
  const snapshot = JSON.parse(stored.snapshot);
  if (read && (!Array.isArray(snapshot) || !snapshot[2]?.senses)) return stored;
  const convert = read ? decodeLocalFields : encodeLocalFields;
  const from = read ? "sense" : "meaning";
  const to = read ? "meaning" : "sense";
  const panel = (value: string) => (value === from + "s" ? to + "s" : value);
  // Only translate structural prefixes. Conflict IDs end with the exact
  // serialized before/after values, which can themselves contain field names.
  const prefix = read
    ? /^(omit:)?sense(_group_id)?:/
    : /^(omit:)?meaning(_group_id)?:/;
  const rowKey = (key: string) => key.replace(prefix, "$1" + to + "$2:");
  function renameKeys(
    record: Record<string, unknown>,
    rename: (key: string) => string
  ) {
    return Object.fromEntries(
      Object.entries(record).map(([key, value]) => {
        const target = rename(key);
        if (target !== key && Object.hasOwn(record, target))
          throw new Error("Conflicting import progress fields");
        return [target, value];
      })
    );
  }
  // currentSuggestion compares JSON.stringify(input) byte for byte. Preserve
  // property order and leave user text, option labels and unrelated keys alone.
  const suggestions =
    stored.suggestions &&
    Object.fromEntries(
      Object.entries(stored.suggestions).map(([id, suggestion]) => {
        const input = JSON.parse(suggestion.source);
        const mapped = renameKeys(input, (key) => (key === from ? to : key));
        return [id, { ...suggestion, source: JSON.stringify(mapped) }];
      })
    );
  snapshot[2] = convert(snapshot[2]);
  snapshot[4] = snapshot[4].map(panel);
  if (typeof snapshot[3] === "string" && snapshot[3].startsWith("["))
    snapshot[3] = JSON.stringify(convert(JSON.parse(snapshot[3])));
  const { [from]: selected, ...view } = stored.view as ReviewView & {
    sense?: string;
  };
  return {
    ...stored,
    snapshot: JSON.stringify(snapshot),
    suggestions,
    view: {
      ...view,
      [to]: selected,
      panel: view.panel && panel(view.panel),
      source: view.source && rowKey(view.source)
    },
    excluded: stored.excluded.map(panel),
    choices: renameKeys(stored.choices, rowKey),
    edits: renameKeys(stored.edits, rowKey),
    history: stored.history.map((step) => ({
      ...step,
      draft: convert(step.draft),
      panels: step.panels?.map(panel)
    }))
  };
}

export function getProgress(key: string): Progress | undefined {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      stored &&
      typeof stored.url === "string" &&
      typeof stored.digest === "string" &&
      Array.isArray(stored.history) &&
      Array.isArray(stored.bindings) &&
      stored.edits &&
      stored.choices &&
      stored.view &&
      Array.isArray(stored.excluded)
    )
      return mapProgress(stored, "read") as Progress;
  } catch {
    return undefined;
  }
}
export function rowId(row: ImportRow) {
  if (row.field === "forms") return row.key;
  return row.itemKey ?? row.key.split(":").slice(0, 2).join(":");
}
export function readingKey(reading: Reading) {
  return JSON.stringify([reading.pos, reading.type, reading.spelling]);
}
export function reviewDocument(doc: YuqueDocument, edits: Edits) {
  if (!Object.keys(edits).length) return doc;
  const groups = doc.groups.map((g, i) => {
    const p = edits["group:" + i];
    return p
      ? {
          ...g,
          zh: p.zh ?? g.zh,
          en: p.en ?? g.en,
          subZh: p.subZh ?? g.subZh,
          subEn: p.subEn ?? g.subEn
        }
      : g;
  });
  const counts = new Map<string, number>();
  const forms = doc.forms.map((f) => {
    const key = readingKey(f);
    const index = counts.get(key) ?? 0;
    counts.set(key, index + 1);
    const patch = edits["forms:" + key];
    return patch
      ? {
          ...f,
          ipa: patch["ipa" + index] ?? f.ipa,
          actual: patch["actual" + index] ?? f.actual
        }
      : f;
  });
  const meanings = doc.meanings.map((s) => {
    const patch = edits["meaning:" + s.number];
    const group = patch?.group ?? s.group;
    const mapped = groups[doc.groups.findIndex((g) => g.zh === group)];
    return {
      ...s,
      level: patch?.level ?? s.level,
      group: mapped?.zh ?? group,
      definitions: s.definitions.map((d, i) => {
        const v = edits["definitions:" + s.number + ":" + i];
        return v
          ? {
              ...d,
              text: v.text ?? d.text,
              level: v.level ?? d.level,
              style:
                v.style === "sentence" || v.style === "definition"
                  ? v.style
                  : d.style
            }
          : d;
      }),
      equivalents: s.equivalents.map((d, i) => {
        const v = edits["equivalents:" + s.number + ":" + i];
        return v
          ? {
              ...d,
              word: v.word ?? d.word,
              usage: v.usage ?? d.usage,
              score: v.score ?? d.score
            }
          : d;
      }),
      examples: s.examples.map((d, i) => {
        const v = edits["examples:" + s.number + ":" + i];
        return v
          ? {
              ...d,
              text: v.text ?? d.text,
              translation: v.translation ?? d.translation,
              level: v.level ?? d.level
            }
          : d;
      }),
      relations: s.relations.map((d, i) => {
        const v = edits["relations:" + s.number + ":" + i];
        return v
          ? {
              ...d,
              word: v.word ?? d.word,
              score: v.score ?? d.score,
              gloss: v.gloss ?? d.gloss
            }
          : d;
      })
    };
  });
  return { ...doc, forms, groups, meanings } satisfies YuqueDocument;
}
export function additions(plan: ImportPlan) {
  return plan.rows.filter((r) => r.status === "add" && r.content);
}
// After the first save the server distinguishes a cleared section from
// an older client that omitted it entirely.
export function undoDraft(before: NextDraft, saved: NextDraft): NextDraft {
  return {
    ...before,
    ...(saved.form_editor && !before.form_editor
      ? { form_editor: emptyFormEditor() }
      : {}),
    ...(saved.grammar_structures && !before.grammar_structures
      ? { grammar_structures: [] }
      : {}),
    ...(saved.meaning_groups && !before.meaning_groups
      ? { meaning_groups: [] }
      : {})
  };
}
