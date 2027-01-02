import { RuleComparison } from "./RuleComparison";
import { currentTemplate, nextNumber } from "./workspace";
import { gradedRequest } from "./graded";
import { useState } from "react";
import { MarkdownBody } from "./MarkdownBody";
import { Button, Tag } from "@nyaapet/ui/admin/display";
import { Input, Select, Checkbox } from "@nyaapet/ui/admin/forms";
import { Save, Play, Pencil, Eye, MessageSquare } from "lucide-react";
import { sections, templateLabel, type Template, type Thread } from "./model";
import { useStudioT } from "./messages";

export function TemplateEditor({
  current,
  templates,
  update,
  busy,
  dirty,
  save,
  backToChat,
  preview
}: {
  current: Thread;
  templates: Template[];
  update: (change: Partial<Thread>) => void;
  busy: boolean;
  dirty: boolean;
  preview?: () => void;
  save: () => void;
  backToChat: () => void;
}) {
  const t = useStudioT();
  const name = current.name.trim();
  const rules = current.rules.trim();
  const versions = templates.filter(
    (v) => v.name === name && v.section === current.section
  );
  const saved = currentTemplate(current, templates);
  const [comparing, setComparing] = useState(false);
  const [prior, setPrior] = useState<string>();
  const [editing, setEditing] = useState(!rules);
  const showPreview = !!rules && !editing;
  const next = nextNumber(versions);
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
      {current.origin && current.origin.id !== saved?.id && (
        <small>
          {t("sourceVersion")} ·{" "}
          {templateLabel(current.origin.name, current.origin.version)}
        </small>
      )}
      {versions.length > 0 && (
        <div className="studio-compare-bar">
          <Button
            size="small"
            disabled={busy}
            onClick={() => setComparing(true)}
          >
            {t("compare")} · {versions.length}
          </Button>
        </div>
      )}
      {prior !== undefined && (
        <Button
          type="link"
          disabled={busy}
          onClick={() => {
            update({ rules: prior });
            setPrior(undefined);
          }}
        >
          {t("undoDraft")}
        </Button>
      )}
      {comparing && (
        <RuleComparison
          before={current.rules}
          versions={versions}
          busy={busy}
          close={() => setComparing(false)}
          apply={(text) => {
            setPrior(current.rules);
            update({ rules: text });
            setComparing(false);
            setEditing(false);
          }}
        />
      )}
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
            onChange={(e) => {
              setPrior(undefined);
              update({ rules: e.target.value });
            }}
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
      {preview && (
        <Button icon={<Play />} block onClick={preview}>
          {t("trialMode")}
        </Button>
      )}
    </>
  );
}
