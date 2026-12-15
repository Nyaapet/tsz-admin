import { gradedRequest } from "./graded";
import { useState } from "react";
import { MarkdownBody } from "./MarkdownBody";
import { Button, Tag } from "@tsz/ui/admin/display";
import { Input, Select, Checkbox } from "@tsz/ui/admin/forms";
import {
  ChevronDown,
  Save,
  Play,
  Pencil,
  Eye,
  MessageSquare
} from "lucide-react";
import { sections, words, type Template, type Thread } from "./model";
import { useStudioT } from "./messages";

export function TemplateEditor({
  current,
  templates,
  update,
  busy,
  dirty,
  batch,
  setBatch,
  save,
  backToChat,
  preview
}: {
  current: Thread;
  templates: Template[];
  update: (change: Partial<Thread>) => void;
  busy: boolean;
  dirty: boolean;
  batch: string;
  setBatch: (text: string) => void;
  save: () => void;
  backToChat: () => void;
  preview: (words: string[]) => void;
}) {
  const t = useStudioT();
  const name = current.name.trim();
  const rules = current.rules.trim();
  const versions = templates.filter(
    (v) => v.name === name && v.section === current.section
  );
  const saved = versions.find((v) => v.text === rules);
  const [editing, setEditing] = useState(!rules);
  const showPreview = !!rules && !editing;
  const next = 1 + versions.reduce((n, v) => Math.max(n, v.version), 0);
  let list: string[] = [];
  try {
    list = words(batch);
  } catch {
    list = [];
  }
  return (
    <>
      <div className="studio-form-line">
        <label>
          {t("name")}
          <Input
            aria-label={t("name")}
            placeholder={t("nameHint")}
            maxLength={80}
            value={current.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <div className="studio-field">
          <span>{t("section")}</span>
          <Select
            aria-label={t("section")}
            value={current.section}
            options={sections.map((value) => ({ value, label: t(value) }))}
            onChange={(section) => update({ section })}
          />
        </div>
      </div>
      <div className="studio-rule-field">
        <div className="studio-field-header">
          <span>{t("ruleLabel")}</span>
          {!showPreview && <small>{current.rules.length} / 4000</small>}
          {rules && (
            <Button
              type="text"
              size="small"
              icon={showPreview ? <Pencil /> : <Eye />}
              onClick={() => setEditing(showPreview)}
            >
              {t(showPreview ? "editRules" : "previewRules")}
            </Button>
          )}
        </div>
        {showPreview ? (
          <div className="studio-rule-preview">
            <MarkdownBody text={current.rules} />
          </div>
        ) : (
          <Input.TextArea
            aria-label={t("rules")}
            placeholder={t("ruleHint")}
            maxLength={4000}
            rows={9}
            value={current.rules}
            disabled={busy}
            onChange={(e) => update({ rules: e.target.value })}
          />
        )}
      </div>
      <div className="studio-save-row">
        {saved ? (
          <Tag color={dirty ? "processing" : "success"}>
            V{saved.version} · {dirty ? t("saving") : t("saved")}
          </Tag>
        ) : (
          <span>{name ? "V" + next : t("draftState")}</span>
        )}
        {saved ? (
          <Button type="text" icon={<MessageSquare />} onClick={backToChat}>
            {t("backToChat")}
          </Button>
        ) : (
          <Button
            icon={<Save />}
            disabled={busy || !name || !rules}
            onClick={() => {
              save();
              setEditing(false);
            }}
          >
            {t("save")}
          </Button>
        )}
      </div>
      <Checkbox
        checked={current.graded ?? gradedRequest(rules, "")}
        disabled={busy}
        onChange={(e) => update({ graded: e.target.checked })}
      >
        {t("graded")}
      </Checkbox>
      <details className="studio-batch" open={!!rules}>
        <summary>
          <ChevronDown />
          {t("batch")}
        </summary>
        <Input.TextArea
          aria-label={t("terms")}
          placeholder={t("terms")}
          rows={3}
          value={batch}
          disabled={busy}
          onChange={(e) => setBatch(e.target.value)}
        />
        <div aria-live="polite" className="studio-batch-note">
          {list.length
            ? t("cost", { count: list.length })
            : batch.trim()
              ? t("terms")
              : !rules
                ? t("needsRules")
                : t("previewOnly")}
        </div>
        <Button
          icon={<Play />}
          block
          disabled={busy || !list.length || !rules}
          onClick={() => preview(list)}
        >
          {t("batch")}
        </Button>
      </details>
    </>
  );
}
