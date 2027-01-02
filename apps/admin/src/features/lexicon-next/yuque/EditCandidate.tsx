import { useEditableLevels } from "@/features/lexicon-next/preA1";
import { useState } from "react";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { Input, Select } from "@nyaapet/ui/admin/forms";
import { Button, Alert } from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "../formGenerationMessages";
import { commonnessUnits } from "../equivalents";
import { rowId } from "./review";
import type { ImportRow } from "./merge";
import type { YuqueController } from "./useYuque";

type Field = {
  key: string;
  label: string;
  value: string;
  options?: { value: string; label: string }[];
  long?: boolean;
  optional?: boolean;
  limit?: number;
};
export function EditCandidate({
  reader,
  row,
  close
}: {
  reader: YuqueController;
  row: ImportRow;
  close: () => void;
}) {
  const { t } = useFormGenerationTranslation();
  const editableLevels = useEditableLevels();
  const { t: editor } = useLexiconEditorTranslation();
  const [changes, change] = useState<Record<string, string>>({});
  const [error, fail] = useState(false);
  const c = row.content;
  if (!c || !reader.loaded) return null;
  const id = rowId(row);
  const fields: Field[] = [];
  const level = (v: string) => ({
    key: "level",
    value: v,
    label: t(c.kind === "examples" ? "y_exampleLevel" : "y_level"),
    options: [
      { value: "", label: t("y_unrated") },
      ...editableLevels.map((value) => ({ label: value, value }))
    ],
    optional: true
  });
  switch (c.kind) {
    case "forms":
      c.value.forEach((r, i) => {
        const label =
          r.style === "weak"
            ? editor("reading_weak")
            : r.style === "strong"
              ? editor("reading_strong")
              : r.spelling;
        fields.push(
          {
            key: "ipa" + i,
            value: r.ipa,
            label: label + " · " + t("y_dictionary")
          },
          {
            key: "actual" + i,
            value: r.actual,
            label: label + " · " + t("y_actual"),
            optional: true
          }
        );
      });
      break;
    case "groups":
      for (const key of ["zh", "en", "subZh", "subEn"] as const)
        fields.push({
          key,
          label: t(`y_${key}`),
          value: c.value[key],
          optional: key.startsWith("sub")
        });
      break;
    case "meanings":
      fields.push(level(c.value.level));
      if (reader.loaded.doc.groups.length)
        fields.push({
          key: "group",
          label: t("y_group"),
          value:
            reader.edits[id]?.group ??
            reader.loaded.doc.meanings.find((v) => v.number === row.number)
              ?.group ??
            "",
          options: reader.loaded.doc.groups.map((g, i) => ({
            value: g.zh,
            label: reader.plans?.doc.groups[i]?.zh ?? g.zh
          }))
        });
      break;
    case "definitions":
      fields.push(
        level(c.value.level),
        {
          key: "style",
          value: c.value.style,
          label: t("y_style"),
          options: [
            { value: "sentence", label: editor("next_editor_style_sentence") },
            {
              value: "definition",
              label: editor("next_editor_definition_mode")
            }
          ]
        },
        {
          key: "text",
          label: editor("definition_sentence"),
          value: c.value.text,
          long: true
        }
      );
      break;
    case "examples":
      fields.push(
        {
          key: "text",
          label: t("y_text"),
          value: c.value.text,
          long: true,
          limit: 500
        },
        {
          key: "translation",
          label: t("y_translation"),
          value: c.value.translation,
          long: true
        },
        level(c.value.level || reader.choices[row.key] || "")
      );
      break;
    case "equivalents":
    case "relations":
      fields.push(
        { key: "word", label: t("y_word"), value: c.value.word, limit: 200 },
        {
          key: "score",
          value: c.value.score,
          label: t(c.kind === "equivalents" ? "y_commonness" : "y_score"),
          optional: c.kind === "equivalents"
        },
        c.kind === "equivalents"
          ? {
              key: "usage",
              label: t("y_usage"),
              value: c.value.usage,
              optional: true
            }
          : {
              key: "gloss",
              label: t("y_gloss"),
              value: c.value.gloss,
              long: true
            }
      );
  }
  function submit() {
    const patch = { ...reader.edits[id] };
    for (const field of fields) {
      const v = (changes[field.key] ?? field.value).trim();
      if (
        (!field.optional && !v) ||
        /[\p{Cc}]/u.test(v) ||
        (field.key === "score" &&
          v &&
          (c?.kind === "equivalents"
            ? commonnessUnits(v) === undefined
            : !/^\d+(?:\.\d{1,2})?$/.test(v) || Number(v) > 100))
      ) {
        fail(true);
        return;
      }
      if (field.key in changes) patch[field.key] = v;
    }
    if (
      c?.kind === "groups" &&
      reader.plans?.doc.groups.some(
        (g, i) =>
          "group:" + i !== id && (g.zh === patch.zh || g.en === patch.en)
      )
    ) {
      fail(true);
      return;
    }
    reader.setEdits((prev) => ({ ...prev, [id]: patch }));
    if (c?.kind === "examples" && "level" in changes)
      reader.decide((prev) => ({ ...prev, [row.key]: "" }));
    close();
  }
  return (
    <Modal
      open
      title={t("y_edit")}
      okText={t("y_previewChange")}
      cancelText={editor("cancel")}
      onCancel={close}
      onOk={submit}
      okButtonProps={{ disabled: !Object.keys(changes).length }}
    >
      <div className="yuque-edit">
        {fields.map((f) => {
          const value = changes[f.key] ?? f.value;
          const update = (v: string) =>
            change((prev) => ({ ...prev, [f.key]: v }));
          const props = {
            "aria-label": f.label,
            value,
            maxLength: f.limit ?? (f.long ? 5000 : 200)
          };
          return (
            <label key={f.key}>
              {f.label}
              {f.options ? (
                <Select
                  aria-label={f.label}
                  value={value}
                  options={f.options}
                  onChange={update}
                />
              ) : f.long ? (
                <Input.TextArea
                  {...props}
                  rows={3}
                  onChange={(e) => update(e.target.value)}
                />
              ) : (
                <Input {...props} onChange={(e) => update(e.target.value)} />
              )}
            </label>
          );
        })}
        {error && <Alert type="error" title={t("y_invalidEdit")} />}
        {reader.edits[id] && (
          <Button
            onClick={() => {
              reader.setEdits((prev) => {
                const next = { ...prev };
                delete next[id];
                return next;
              });
              close();
            }}
          >
            {t("y_restore")}
          </Button>
        )}
      </div>
    </Modal>
  );
}
