// IndexedDB v1 is shared with older tabs. Keep the persisted format stable,
// including references in annotations, example sentences and dialect pairs.
const localFields = new Map([
  ["senses", "meanings"],
  ["sense_groups", "meaning_groups"],
  ["sense_group_id", "meaning_group_id"],
  ["sense_id", "meaning_id"],
  ["target_sense_id", "target_meaning_id"]
]);
const storedFields = new Map([...localFields].map(([from, to]) => [to, from]));

function mapSnapshotFields(
  value: unknown,
  fields: Map<string, string>,
  idMap = false
): unknown {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value))
    return value.map((item) => mapSnapshotFields(item, fields));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      const name = idMap ? key : (fields.get(key) ?? key);
      if (name !== key && Object.hasOwn(value, name))
        throw new Error("Conflicting local draft fields");
      return [name, mapSnapshotFields(item, fields, key === "edited_pairs")];
    })
  );
}

export function decodeLocalFields(value: unknown) {
  return mapSnapshotFields(value, localFields);
}
export function encodeLocalFields(value: unknown) {
  return mapSnapshotFields(value, storedFields);
}
