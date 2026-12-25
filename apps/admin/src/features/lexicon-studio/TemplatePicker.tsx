import { useEffect, useState } from "react";
import { Button, Space, Alert, Skeleton } from "@tsz/ui/admin/display";
import { Checkbox, Input } from "@tsz/ui/admin/forms";
import type { NextStudioDocument } from "@tsz/types";
import { baseName, decode, effectiveRules, type Template } from "./model";
import { useStudioT } from "./messages";

export type StudioReader = (
  signal?: AbortSignal
) => Promise<NextStudioDocument>;
export function TemplatePicker({
  load,
  section,
  change,
  disabled,
  templatesOnly = false
}: {
  load: StudioReader;
  section: Template["section"];
  change: (text: string) => void;
  disabled: boolean;
  templatesOnly?: boolean;
}) {
  const t = useStudioT();
  const [expanded, setExpanded] = useState(false);
  const [templates, setTemplates] = useState<Template[]>();
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Template[]>([]);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!expanded || templates || failed) return;
    const controller = new AbortController();
    load(controller.signal)
      .then((r) => {
        if (!controller.signal.aborted)
          setTemplates(
            decode(r.document).templates.filter(
              (v) =>
                v.section === "all" ||
                v.section === section ||
                section === "all" ||
                (section === "meanings" && v.section === "dialect")
            )
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [load, expanded, templates, failed, section]);
  function update(list: Template[], temp: string) {
    setSelected(list);
    setNote(temp);
    change(effectiveRules(list, temp));
  }
  const count = effectiveRules(selected, note).length;
  return (
    <details
      className="studio-template-picker"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary onClick={() => setExpanded(true)}>
        {t("select")}
        {count > 0 ? " · " + count + " / 4000" : ""}
      </summary>
      {expanded && (
        <Space direction="vertical">
          {failed ? (
            <Alert
              type="error"
              title={t("loadFailed")}
              action={
                <Button onClick={() => setFailed(false)}>{t("retry")}</Button>
              }
            />
          ) : templates ? (
            [
              ...templates,
              ...selected.filter(
                (v) => !templates.some((item) => item.id === v.id)
              )
            ].map((v) => (
              <Checkbox
                key={v.id}
                checked={selected.some(
                  (item) => item.id === v.id && item.text === v.text
                )}
                disabled={disabled}
                onChange={(e) => {
                  const rest = selected.filter((x) => x.section !== v.section);
                  update(e.target.checked ? [...rest, v] : rest, note);
                }}
              >
                {baseName(v.name)} · {t(v.section)} V{v.version}
              </Checkbox>
            ))
          ) : (
            <Skeleton active />
          )}
          {templates && (
            <Button
              type="link"
              size="small"
              disabled={disabled}
              onClick={() => setTemplates(undefined)}
            >
              {t("refreshTemplates")}
            </Button>
          )}
          <a href="/lexicon-next/studio" target="_blank" rel="noreferrer">
            {t("open")}
          </a>
          {!templatesOnly && (
            <Input.TextArea
              aria-label={t("note")}
              placeholder={t("note")}
              maxLength={4000}
              disabled={disabled}
              rows={2}
              value={note}
              onChange={(e) => update(selected, e.target.value)}
            />
          )}
          {count > 4000 && <Alert type="warning" title={t("over")} />}
        </Space>
      )}
    </details>
  );
}
