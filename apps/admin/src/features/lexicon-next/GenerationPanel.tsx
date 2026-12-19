import { ImportActions } from "./yuque/ImportActions";
import { useYuque } from "./yuque/useYuque";
import { ImportView } from "./yuque/ImportView";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import { useReloadProtection } from "@tsz/shared/recovery";
import { Alert, Button, Space } from "@tsz/ui/admin/display";
import { Checkbox } from "@tsz/ui/admin/forms";
import { Drawer, Modal } from "@tsz/ui/admin/overlays";
import { TemplatePicker } from "../lexicon-studio/TemplatePicker";
import { GenerationContext } from "./generationContext";
import { EntryStudio } from "./EntryStudio";
import { EntryPreview } from "./EntryPreview";
import { useEntryGeneration, type GenerationProps } from "./useEntryGeneration";

export function GenerationPanel({
  children,
  visible = true,
  ...props
}: GenerationProps & { children: ReactNode; visible?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!open || !visible) {
      trigger.current?.focus();
      trigger.current = null;
    }
  }, [open, visible]);
  function show(button: HTMLElement) {
    trigger.current = button;
    setOpen(true);
  }
  return (
    <GenerationContext.Provider value={visible ? show : null}>
      {children}
      {visible && open && (
        <StudioSession
          key={JSON.stringify([
            props.entryId,
            props.draft.headword,
            props.medium,
            props.target,
            props.importer
              ? props.sections.includes("examples")
              : props.available,
            props.importer?.actor,
            props.configuredExamples !== undefined
          ])}
          {...props}
          close={() => setOpen(false)}
        />
      )}
    </GenerationContext.Provider>
  );
}

type StudioProps = GenerationProps & { close: () => void };
function StudioSession(props: StudioProps) {
  const reader = useYuque(props);
  return <StudioDrawer key={props.revision} {...props} reader={reader} />;
}
function StudioDrawer(
  props: StudioProps & { reader: ReturnType<typeof useYuque> }
) {
  const { t } = useLexiconEditorTranslation();
  const { t: tr } = useFormGenerationTranslation();
  const {
    draft,
    target,
    medium,
    chat,
    loadStudio,
    disabled,
    available = true,
    refreshReference,
    close
  } = props;
  const [removing, setRemoving] = useState(false);
  const [template, setTemplate] = useState("");
  const [context, setContext] = useState({
    busy: false,
    unsent: false,
    invokingYuque: false,
    requirements: "",
    reply: ""
  });
  const [includeReply, setIncludeReply] = useState(true);
  const instructions = [
    template,
    context.requirements,
    includeReply ? context.reply : ""
  ]
    .filter(Boolean)
    .join("\n\n");
  const reader = props.reader;
  const run = useEntryGeneration(props, instructions);
  const locked = disabled || !available || run.pending || run.applying;
  const preview = !reader.state && run.preview && run.result;
  const documentOpen = reader.expanded && !!reader.loaded;
  const importBusy = disabled || context.busy || run.pending || run.applying;
  const overLimit = instructions.length > 4000;
  useReloadProtection(
    "lexicon-entry-generation",
    run.pending || run.applying || reader.saving
      ? "saving"
      : template.trim()
        ? "dirty"
        : "clean"
  );
  const dictionary = refreshReference
    ? (
        source: Parameters<typeof refreshReference>[1]["source"],
        signal: AbortSignal
      ) =>
        refreshReference(
          props.entryId,
          { base_revision: props.revision, headword: draft.headword, source },
          signal
        )
    : undefined;
  return (
    <Drawer
      title={t("entry_ai_assistant")}
      open
      size={
        documentOpen ? "min(1500px, 100vw)" : "min(800px, calc(100vw - 32px))"
      }
      classNames={{ body: "entry-studio-body" }}
      onClose={() => {
        if (!run.applying && !reader.saving) close();
      }}
      footer={
        <div className="entry-studio-footer">
          {documentOpen ? (
            <ImportActions
              reader={reader}
              busy={importBusy}
              importer={props.importer}
            />
          ) : reader.state ? (
            <Space wrap>
              <Button
                onClick={() =>
                  reader.loaded &&
                  (reader.history.length ||
                    Object.keys(reader.edits).length ||
                    Object.keys(reader.choices).length ||
                    reader.excluded.length)
                    ? setRemoving(true)
                    : reader.reset(reader.canResume)
                }
                disabled={context.busy}
              >
                {tr("y_remove")}
              </Button>
              {removing && (
                <Modal
                  open
                  title={tr("y_remove")}
                  cancelText={t("cancel")}
                  okText={tr("y_remove")}
                  onCancel={() => setRemoving(false)}
                  onOk={() => {
                    setRemoving(false);
                    reader.reset();
                  }}
                >
                  {tr("y_discard")}
                </Modal>
              )}
              {reader.loaded && (
                <Button disabled={importBusy} onClick={() => reader.show(true)}>
                  {tr("y_reopen")}
                </Button>
              )}
            </Space>
          ) : (
            <>
              {!preview && context.reply && (
                <Checkbox
                  checked={includeReply}
                  disabled={locked || context.busy}
                  onChange={(e) => setIncludeReply(e.target.checked)}
                >
                  {tr("entry_use_reply")}
                </Checkbox>
              )}
              <Space wrap>
                {!preview && run.result && (
                  <Button
                    disabled={locked || context.busy}
                    onClick={run.showPreview}
                  >
                    {tr("entry_show_preview")}
                  </Button>
                )}
                {preview && (
                  <Button
                    disabled={run.pending || run.applying}
                    onClick={run.back}
                  >
                    {tr("entry_back")}
                  </Button>
                )}
                {run.pending ? (
                  <Button onClick={run.stop}>{tr("entry_ai_form_stop")}</Button>
                ) : (
                  <Button
                    disabled={
                      locked || context.busy || context.unsent || overLimit
                    }
                    onClick={() => void run.start()}
                  >
                    {run.resumable
                      ? tr("entry_ai_form_resume")
                      : run.result
                        ? t("entry_ai_refresh")
                        : t("entry_ai_generate_entry")}
                  </Button>
                )}
                {preview && run.canApply && (
                  <Button
                    type="primary"
                    loading={run.applying}
                    disabled={locked}
                    onClick={() => void run.apply()}
                  >
                    {run.retryFill
                      ? t("entry_ai_retry_fill")
                      : tr("section_apply")}
                  </Button>
                )}
              </Space>
            </>
          )}
        </div>
      }
    >
      <div className="entry-studio-shell">
        {disabled && props.disabledReason && (
          <Alert type="warning" title={props.disabledReason} />
        )}
        {!available &&
          !documentOpen &&
          !context.invokingYuque &&
          !reader.state?.reading && (
            <Alert
              type="info"
              title={
                reader.enabled ? tr("y_noModel") : t("entry_ai_unavailable")
              }
            />
          )}
        {!reader.state && run.error && <Alert type="error" title={run.error} />}
        {!reader.state && run.feedback && (
          <Alert type="info" title={run.feedback} />
        )}
        {!reader.state && !preview && overLimit && (
          <Alert type="warning" title={tr("section_preview_limit")} />
        )}
        {!reader.state &&
          !preview &&
          context.unsent &&
          !context.invokingYuque && (
            <span className="entry-studio-note">{tr("entry_unsent")}</span>
          )}
        {preview && (
          <EntryPreview
            generation={preview}
            medium={medium}
            catalog={props.catalog}
            refreshReference={locked ? undefined : dictionary}
          />
        )}
        {documentOpen && (
          <ImportView
            reader={reader}
            examples={props.sections.includes("examples")}
          />
        )}
        <div className="entry-studio-chat" hidden={!!preview || documentOpen}>
          {loadStudio && (
            <div className="entry-studio-templates">
              <TemplatePicker
                section="all"
                load={loadStudio}
                disabled={locked || context.busy || !!reader.state?.reading}
                change={setTemplate}
              />
            </div>
          )}
          {chat && (
            <EntryStudio
              draft={draft}
              medium={medium}
              target={target}
              configuredExamples={props.configuredExamples}
              template={template}
              chat={chat}
              dictionary={dictionary}
              disabled={disabled || run.pending || run.applying}
              modelAvailable={available}
              reader={reader}
              update={setContext}
            />
          )}
        </div>
      </div>
    </Drawer>
  );
}
