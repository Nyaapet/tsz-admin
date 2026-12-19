import { useState } from "react";
import { Button, Alert, Space, Tag } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "../formGenerationMessages";
import { panelOf, panels } from "./merge";
import { additions } from "./review";
import type { YuqueController, Importer } from "./useYuque";

export function ImportActions({
  reader,
  busy,
  importer
}: {
  reader: YuqueController;
  busy: boolean;
  importer?: Importer;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const [dialog, setDialog] = useState<
    "single" | "bulk" | "history" | "undo"
  >();
  const { saving, setSaving } = reader;
  const [failed, setFailed] = useState(false);
  const { plans, stale, history, view } = reader;
  const disabled = busy || saving || stale;
  const plan = dialog === "single" ? plans?.single : plans?.bulk;
  const items = plan ? additions(plan) : [];
  const unresolved =
    plan?.rows.filter(
      (r) => r.status === "review" || r.status === "conflict"
    ) ?? [];
  const close = () => setDialog(undefined);
  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      setFailed(!(await importer?.save?.()));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="yuque-footer">
      <Button disabled={busy || saving} onClick={() => reader.show(false)}>
        {t("entry_back")}
      </Button>
      {reader.loaded && !reader.loaded.link.youdao && (
        <Button
          disabled={busy || saving}
          onClick={() => void reader.read(reader.loaded!.link)}
        >
          {t("y_refresh")}
        </Button>
      )}
      {plans && (
        <div className="yuque-impact">
          <strong>{t("y_impact", { count: plans.additions })}</strong>
          <span>
            {t("y_scope", { count: plans.selected.length })}
            {plans.unresolved > 0 &&
              " · " + t("y_ready") + " " + plans.unresolved}
          </span>
          {plans.dependencies > 0 && (
            <span>{t("y_extra", { count: plans.dependencies })}</span>
          )}
        </div>
      )}
      {!!history.length && (
        <Button disabled={disabled} onClick={() => setDialog("history")}>
          {t("y_history")} ({history.length})
        </Button>
      )}
      {!!history.length && (
        <Button disabled={disabled} onClick={() => setDialog("undo")}>
          {t("y_undo")}
        </Button>
      )}
      <Button
        disabled={disabled || !plans?.single?.changed || !!plans.single.blocked}
        onClick={() => setDialog("single")}
      >
        {t(view.sense ? "y_senseApply" : "y_single")}
      </Button>
      <Button
        type={importer?.dirty ? "default" : "primary"}
        disabled={
          disabled ||
          !plans?.selected.length ||
          !plans.bulk.changed ||
          !!plans.bulk.blocked
        }
        onClick={() => setDialog("bulk")}
      >
        {t(
          plans && plans.selected.length !== plans.available.length
            ? "y_selected_apply"
            : "section_apply"
        )}
      </Button>
      {importer?.save && (
        <Button
          type={importer.dirty ? "primary" : "default"}
          disabled={busy || !importer.dirty || saving}
          loading={saving}
          onClick={() => void save()}
        >
          {t("y_save")}
        </Button>
      )}
      {failed && <Alert type="error" title={t("y_failedSave")} />}
      {(dialog === "single" || dialog === "bulk") && plan && (
        <Modal
          open
          title={t("y_impact", { count: items.length })}
          okText={t("y_confirm")}
          cancelText={editor("cancel")}
          onCancel={close}
          okButtonProps={{
            disabled: disabled || !plan.changed || !!plan.blocked
          }}
          onOk={() => {
            reader.apply(dialog === "single");
            close();
          }}
        >
          <div className="yuque-edit">
            {panels.map((p) => {
              const count = items.filter((r) => panelOf(r) === p).length;
              return count ? (
                <div className="yuque-summary" key={p}>
                  {editor(`entry_ai_${p}`)}
                  <Tag>{t("y_items", { count })}</Tag>
                </div>
              ) : null;
            })}
            {!!unresolved.length && (
              <Alert
                type="warning"
                title={t("y_skipReview", { count: unresolved.length })}
                description={
                  unresolved.some((r) => r.field === "sub")
                    ? t("y_unmatched")
                    : undefined
                }
              />
            )}
            <span>{t("y_applyHelp")}</span>
          </div>
        </Modal>
      )}
      {dialog === "history" && (
        <Modal open title={t("y_history")} onCancel={close} footer={null}>
          <div className="yuque-edit">
            {history
              .map((step, i) => (
                <div key={i} className="yuque-summary">
                  <Space>
                    {step.time && (
                      <span className="yuque-secondary">
                        {new Date(step.time).toLocaleTimeString()}
                      </span>
                    )}
                    {step.panels
                      ?.map((p) =>
                        p === "warning"
                          ? t("y_warning")
                          : editor(`entry_ai_${p}`)
                      )
                      .join(" · ") ?? "#" + (i + 1)}
                    <Tag>{t("y_items", { count: step.count })}</Tag>
                  </Space>
                  {i === history.length - 1 && (
                    <Button
                      disabled={disabled}
                      onClick={() => setDialog("undo")}
                    >
                      {t("y_undo")}
                    </Button>
                  )}
                </div>
              ))
              .reverse()}
          </div>
        </Modal>
      )}
      {dialog === "undo" && (
        <Modal
          open
          title={
            t("y_undo") +
            " · " +
            t("y_items", { count: history.at(-1)?.count ?? 0 })
          }
          okText={t("y_confirmUndo")}
          cancelText={editor("cancel")}
          onCancel={close}
          onOk={() => {
            reader.undo();
            close();
          }}
          okButtonProps={{ disabled }}
        >
          {t("y_undoHelp")}
        </Modal>
      )}
    </div>
  );
}
