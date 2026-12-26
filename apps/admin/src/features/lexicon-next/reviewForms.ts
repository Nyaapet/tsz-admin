import type { WordPosFormsV3, WordConcreteFormV3 } from "@tsz/types";

interface ReviewGroup {
  id: string;
  number?: number;
  scope: "general" | "dedicated" | "ungrouped";
  forms: (WordConcreteFormV3 & { ordinal?: number })[];
}

export function reviewFormGroups(pos: WordPosFormsV3): ReviewGroup[] {
  const byId = new Map(pos.forms.map((f) => [f.id, f]));
  const linked = new Set<string>();
  const groups: ReviewGroup[] = pos.form_groups.map((group, i) => ({
    id: group.id,
    number: i + 1,
    scope: group.scope,
    forms: group.members.flatMap(({ form_id }) => {
      linked.add(form_id);
      return byId.get(form_id) ?? [];
    })
  }));
  const rest = pos.forms.filter((f) => !linked.has(f.id));
  if (rest.length)
    groups.push({ id: "ungrouped", scope: "ungrouped", forms: rest });
  // Keep the same ordinal as the editor even for identical spellings.
  return groups.map((group) => {
    const counts = new Map<string, number>();
    for (const { form_type } of group.forms)
      counts.set(form_type, (counts.get(form_type) ?? 0) + 1);
    const seen = new Map<string, number>();
    return {
      ...group,
      forms: group.forms.map((form) => {
        if (counts.get(form.form_type) === 1) return form;
        const ordinal = (seen.get(form.form_type) ?? 0) + 1;
        seen.set(form.form_type, ordinal);
        return { ...form, ordinal };
      })
    };
  });
}
export function appliesToMeaning(
  group: Pick<ReviewGroup, "scope" | "id">,
  ids?: string[]
) {
  return (
    group.scope === "general" ||
    (group.scope === "dedicated" && !!ids?.includes(group.id))
  );
}
// Dedicated forms are the first choice, but general groups still apply.
export function applicableGroups(groups: ReviewGroup[], ids?: string[]) {
  return groups
    .filter((g) => appliesToMeaning(g, ids))
    .sort(
      (a, b) =>
        Number(b.scope === "dedicated") - Number(a.scope === "dedicated")
    );
}
