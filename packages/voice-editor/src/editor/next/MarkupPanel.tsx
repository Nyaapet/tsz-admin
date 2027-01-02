import { useVoiceEditorTranslation } from "../i18n";
import { EraserIcon, Redo2Icon, Undo2Icon } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import { useContext, useId, useState, type ReactNode, type Ref } from "react";
import { DialogTextPanel } from "./DialogTextPanel";
import { VoiceDialog } from "../dialog";
import { createPortal } from "react-dom";
import { AnnotationStrip, type AnnotationStripProps } from "./AnnotationStrip";
import type { VoiceEditorProps } from "@nyaapet/tsz-frontend-core/voice/types";
import type { Brush } from "./roles";
import type { LiaisonAnchor, LiaisonDraft, MarkState } from "./tokens";
import { SelectionPanel } from "./SelectionPanel";
import { ShortcutHint } from "./ShortcutHint";

const FORMAT_SHORTCUTS: Record<string, string> = {
  bold: "B",
  italic: "I",
  underline: "U"
};

export interface DropdownTool {
  key: string;
  label: string;
  summary?: string;
  icon?: ReactNode;
  content?: ReactNode;
  className?: string;
  ariaLabel?: string;
  placement?: "bottomLeft" | "topLeft";
  active?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  stayOpen?: boolean;
}

export interface MarkupPanelProps extends Pick<
  AnnotationStripProps,
  | "associationContent"
  | "associationAnchor"
  | "selectedLinkRanges"
  | "linkedRanges"
  | "onWordRange"
  | "textReadOnly"
  | "normalizeTabs"
  | "formattedClipboard"
  | "pasteCaret"
  | "onTextSelection"
  | "onCaretChange"
  | "onInspectPause"
  | "selectedPauseGap"
  | "selectedLiaisonIndex"
  | "measureBowlRef"
  | "bowlEdit"
> {
  mode: VoiceEditorProps["mode"];
  pauseInSettings?: boolean;
  singleWord?: boolean;
  precision?: boolean;
  resetLiaison?: ReactNode;
  onRemoveLiaison?: () => void;

  selectionToolsRef?: Ref<HTMLDivElement>;
  selectionText?: string;
  text: string;
  marks: MarkState;
  brush: Brush;
  draft: LiaisonDraft;
  readOnly?: boolean;
  contentReadOnly?: boolean;
  hideTextEditor?: boolean;
  onRoleRange: (start: number, end: number, mode: "click" | "drag") => void;
  roleAnchorStart?: number;
  onGapClick: (gapIndex: number) => void;
  onLetterClick: (anchor: LiaisonAnchor) => void;
  onLiaisonClick: AnnotationStripProps["onLiaisonClick"];
  onClearAll: () => void;
  inputLabel: string;
  inputDataAttributes?: Record<string, string>;
  inputPlaceholder?: string;
  onTextChange: AnnotationStripProps["onTextChange"];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  tools: DropdownTool[];
  openTool?: string;
  actions?: ReactNode;
  onOpenToolChange: (key?: string) => void;
}

export function MarkupPanel({
  mode,
  pauseInSettings,
  singleWord,
  precision,
  onRemoveLiaison,
  resetLiaison,

  selectionToolsRef,
  selectionText,
  associationContent,
  associationAnchor,
  selectedLinkRanges,
  linkedRanges,
  onWordRange,
  text,
  marks,
  brush,
  draft,
  readOnly,
  contentReadOnly,
  hideTextEditor,
  textReadOnly,
  onRoleRange,
  onTextSelection,
  onCaretChange,
  onInspectPause,
  selectedPauseGap,
  roleAnchorStart,
  onGapClick,
  onLetterClick,
  onLiaisonClick,
  measureBowlRef,
  bowlEdit,
  selectedLiaisonIndex,
  onClearAll,
  inputLabel,
  inputDataAttributes,
  inputPlaceholder,
  normalizeTabs,
  formattedClipboard,
  pasteCaret,
  onTextChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  tools,
  openTool,
  actions: providedActions,
  onOpenToolChange
}: MarkupPanelProps) {
  const { t } = useVoiceEditorTranslation();
  const dialog = useContext(VoiceDialog);
  const actions =
    dialog?.actions && providedActions
      ? createPortal(providedActions, dialog.actions)
      : providedActions;
  const soundSettings = Boolean(
    dialog &&
    (mode === "phoneme-settings" ||
      mode === "spelling-settings" ||
      mode === "dict-phonetic")
  );
  const formSoundSettings = !!dialog?.formSettings && soundSettings;
  const focused = precision || soundSettings;
  const grammarMode = mode === "grammar";
  const associationMode = mode === "association";
  const composedMode = grammarMode || associationMode;
  const studioText = dialog?.formSettings && composedMode;
  const selectionMode =
    grammarMode ||
    associationMode ||
    mode === "spelling" ||
    mode === "spelling-settings" ||
    focused ||
    mode === "phoneme-settings" ||
    mode === "voice-trial";
  const selectionToolsLabel = associationMode
    ? t("text_formatting_and_liaison_marks")
    : mode === "spelling"
      ? t("italics_and_liaison_marks")
      : mode === "voice-trial"
        ? t("phonemes_linked_readings_or_special_readings")
        : t("liaison_marks");
  const [voicesExpanded, setVoicesExpanded] = useState(true);
  const voicesPanelId = useId();
  const headerTools = selectionMode
    ? tools.filter(
        (tool) =>
          tool.key === "text" ||
          tool.key === "bold" ||
          tool.key === "italic" ||
          tool.key === "underline" ||
          tool.key === "phoneme" ||
          (mode === "voice-trial" && tool.key === "pause") ||
          tool.key === "reading" ||
          tool.key === "reading-link" ||
          tool.key.startsWith("association-")
      )
    : [];
  const formatOrder =
    mode === "voice-trial"
      ? ["phoneme", "reading-link", "reading", "pause"]
      : [
          "text",
          "bold",
          "italic",
          "underline",
          "reading",
          "reading-link",
          "association-word",
          "association-phrase"
        ];
  headerTools.sort(
    (left, right) =>
      formatOrder.indexOf(left.key) - formatOrder.indexOf(right.key)
  );
  const topTools = tools.filter(
    (tool) =>
      tool.key === "roles" ||
      tool.key === "liaison" ||
      tool.key === "liaison-adjust"
  );
  const bottomTools = tools.filter(
    (tool) =>
      (tool.key === "pause" && mode !== "voice-trial") || tool.key === "voices"
  );
  // 释义在正文下方常驻入口和时长，例句从上方工具栏展开。
  const pauseTool = bottomTools.find((tool) => tool.key === "pause");
  const toolbarPause = focused && !pauseInSettings ? pauseTool : undefined;
  const uploadTool = selectionMode
    ? tools.find((tool) => tool.key === "uploads")
    : undefined;
  const secondaryTools = tools.filter(
    (tool) =>
      tool.key !== "erase" &&
      tool !== uploadTool &&
      !headerTools.includes(tool) &&
      !topTools.includes(tool) &&
      !bottomTools.includes(tool)
  );
  const eraseTool = tools.find((tool) => tool.key === "erase");
  const marked =
    marks.roles.length +
    marks.liaisons.length +
    marks.passthrough.filter(
      (annotation) =>
        annotation.type === "italic" ||
        annotation.type === "bold" ||
        annotation.type === "underline" ||
        (mode === "voice-trial" &&
          ["phoneme", "say_as", "sub"].includes(annotation.type))
    ).length +
    Object.keys(marks.pauses).length +
    (mode === "voice-trial" ? (linkedRanges?.length ?? 0) : 0);
  const trigger = (tool: DropdownTool, inline: boolean) => {
    const isVoices = inline && tool.key === "voices";
    const isPause = focused && tool.key === "pause";
    const button = (
      <Button
        size="small"
        className={`tsz-ve-tool-toggle ${tool.icon ? "tsz-ve-icon-tool" : ""} ${tool.className ?? ""}`}
        aria-label={tool.ariaLabel ?? tool.label}
        aria-pressed={
          isVoices
            ? undefined
            : studioText && tool.key === "text" && pauseTool?.active
              ? false
              : (tool.active ?? openTool === tool.key)
        }
        aria-expanded={
          isVoices
            ? voicesExpanded
            : isPause
              ? pauseInSettings
                ? undefined
                : Boolean(tool.active)
              : tool.content
                ? inline || openTool === tool.key
                : undefined
        }
        aria-controls={isVoices ? voicesPanelId : undefined}
        disabled={readOnly || tool.disabled}
        onMouseDown={
          inline ||
          tool.key === "italic" ||
          tool.key === "bold" ||
          tool.key === "underline"
            ? (event) => event.preventDefault()
            : undefined
        }
        onClick={() => {
          if (isVoices) {
            setVoicesExpanded((expanded) => !expanded);
            return;
          }
          onOpenToolChange(
            openTool === tool.key && !inline ? undefined : tool.key
          );
        }}
      >
        {tool.icon}
        <span className="tsz-ve-tool-label">{tool.label}</span>
        {tool.summary !== undefined && (
          <span className="tsz-ve-tool-summary">{tool.summary}</span>
        )}
      </Button>
    );
    const shortcut = FORMAT_SHORTCUTS[tool.key];
    const hint =
      tool.disabledReason ??
      (shortcut ? <ShortcutHint shortcut={shortcut} /> : undefined);
    return hint ? <Tooltip title={hint}>{button}</Tooltip> : button;
  };
  const renderTool = (tool: DropdownTool) =>
    tool.content ? (
      <SelectionPanel
        key={tool.key}
        open={openTool === tool.key}
        onDismiss={
          tool.stayOpen ? undefined : () => onOpenToolChange(undefined)
        }
        placement={
          tool.placement === "bottomLeft" ? "bottom-start" : "top-start"
        }
        content={tool.content}
      >
        {trigger(tool, false)}
      </SelectionPanel>
    ) : (
      <span key={tool.key}>{trigger(tool, false)}</span>
    );
  const pausePlacement = openTool === "pause" && brush.kind === "none";
  const strip = (
    <AnnotationStrip
      selectionPopover={focused}
      selectOnStrip={formSoundSettings}
      directLiaison={
        precision &&
        !contentReadOnly &&
        !readOnly &&
        !draft.start &&
        !pausePlacement &&
        (brush.kind === "none" || brush.kind === "liaison-adjust")
      }
      onReturnToText={() => onOpenToolChange("text")}
      showSpeechMarks={mode === "voice-trial"}
      associationContent={associationContent}
      associationAnchor={associationAnchor}
      selectedLinkRanges={selectedLinkRanges}
      linkedRanges={linkedRanges}
      onWordRange={onWordRange}
      inputLabel={inputLabel}
      inputDataAttributes={inputDataAttributes}
      inputPlaceholder={inputPlaceholder}
      normalizeTabs={normalizeTabs}
      formattedClipboard={formattedClipboard}
      pasteCaret={pasteCaret}
      onTextChange={onTextChange}
      text={text}
      marks={marks}
      brush={brush}
      draft={draft}
      readOnly={readOnly}
      textReadOnly={textReadOnly}
      onRoleRange={onRoleRange}
      onTextSelection={onTextSelection}
      onCaretChange={onCaretChange}
      onInspectPause={onInspectPause}
      pausePlacement={pausePlacement}
      selectedPauseGap={selectedPauseGap}
      roleAnchorStart={roleAnchorStart}
      onGapClick={onGapClick}
      onLetterClick={onLetterClick}
      onLiaisonClick={onLiaisonClick}
      measureBowlRef={measureBowlRef}
      bowlEdit={bowlEdit}
      selectedLiaisonIndex={selectedLiaisonIndex}
    />
  );
  const rows = bottomTools.filter(
    (tool) => tool !== toolbarPause || tool.active
  );
  const lowerTools = (
    <>
      {rows.length > 0 && (
        <div className="tsz-ve-bottom-tools">
          {rows.map((tool) => (
            <div
              key={tool.key}
              className="tsz-ve-tool-row"
              data-tool={tool.key}
            >
              {tool !== toolbarPause && (
                <>
                  {trigger(tool, true)}
                  {!(pauseInSettings && tool.key === "pause") && (
                    <span className="tsz-ve-toolbar-divider" aria-hidden />
                  )}
                </>
              )}
              {tool.key === "voices" && uploadTool && renderTool(uploadTool)}
              <div
                className="tsz-ve-tool-content"
                id={tool.key === "voices" ? voicesPanelId : undefined}
                hidden={tool.key === "voices" && !voicesExpanded}
              >
                {tool.content}
              </div>
            </div>
          ))}
        </div>
      )}
      {secondaryTools.length > 0 && (
        <div className="tsz-ve-footer">
          <div className="tsz-ve-secondary-tools">
            {secondaryTools.map(renderTool)}
          </div>
        </div>
      )}
    </>
  );
  if (focused && !hideTextEditor) {
    const isIpa = mode === "actual-pron";
    const contextual = (tool: DropdownTool) =>
      tool.key === "reading" || tool.key in FORMAT_SHORTCUTS;
    const visibleTools = headerTools.filter((tool) => !contextual(tool));
    const showErase =
      eraseTool &&
      (marks.liaisons.length > 0 ||
        Object.keys(marks.pauses).length > 0 ||
        brush.kind === "erase");
    const hidePause = singleWord && !toolbarPause?.active && !showErase;
    const showToolbar =
      !isIpa &&
      !hidePause &&
      (toolbarPause ||
        showErase ||
        visibleTools.some((tool) => pauseInSettings || tool.key !== "text"));
    const inlineHistory = Boolean(
      (formSoundSettings || studioText) && showToolbar
    );
    const formatTools = headerTools.filter(contextual);
    const showRoles =
      grammarMode && selectionText && !draft.start && !contentReadOnly;
    const showFormats = selectionText && formatTools.length > 0 && !draft.start;
    function status() {
      if (selectionText)
        return t("dialog_selected_characters", {
          p0: Array.from(selectionText).length
        });
      if (studioText && brush.kind === "pause")
        return t("choose_a_duration_then_click_word_gaps_esc_to_exit");
      if (studioText && pauseTool?.active)
        return t(
          "choose_a_pause_duration_then_click_a_grey_insertion_point_between_words"
        );
      if (mode === "phoneme-settings")
        return t(
          "select_gaps_in_the_form_spelling_to_add_pauses_edit_phoneme_text_in_the_ext"
        );
      if (soundSettings)
        return t("select_pause_choose_a_duration_and_click_a_word_gap");
      if (contentReadOnly)
        return t(
          "text_is_read_only_select_words_or_phrases_to_edit_their_links"
        );
      return brush.kind === "erase"
        ? t("clear_mode_click_existing_liaison_marks_or_pauses_to_remove_them")
        : t("select_text_to_annotate");
    }
    return (
      <>
        <DialogTextPanel
          selectionToolsRef={selectionToolsRef}
          phonetic={isIpa}
          settings={soundSettings}
          toolbar={
            showToolbar && (
              <>
                {visibleTools.map(renderTool)}
                {toolbarPause && trigger(toolbarPause, true)}
                {showErase && renderTool(eraseTool)}
              </>
            )
          }
          annotation={
            (showFormats || showRoles) && (
              <>
                {showFormats && (
                  <div className="tsz-ve-dialog-format">
                    {formatTools.map(renderTool)}
                  </div>
                )}
                {showRoles &&
                  topTools.find((tool) => tool.key === "roles")?.content}
              </>
            )
          }
          hint={
            hidePause ||
            (dialog?.formSettings && (soundSettings || isIpa)) ||
            (mode === "spelling-settings" && toolbarPause?.active)
              ? null
              : !isIpa
                ? status()
                : undefined
          }
          clear={
            !isIpa && (inlineHistory || marked > 0) ? (
              <Button
                type="text"
                size="small"
                aria-label={t("clear_annotations")}
                title={t("clear_annotations")}
                disabled={readOnly || contentReadOnly || marked === 0}
                icon={<EraserIcon />}
                onClick={onClearAll}
              />
            ) : undefined
          }
          historyHost={dialog?.history}
          inlineHistory={inlineHistory}
          actions={actions}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={onUndo}
          onRedo={onRedo}
          readOnly={readOnly}
          textReadOnly={textReadOnly || contentReadOnly}
          text={text}
          onTextChange={onTextChange}
          onOpenToolChange={onOpenToolChange}
          count={
            soundSettings ||
            contentReadOnly ||
            (dialog?.formSettings && !marks.liaisons.length)
              ? undefined
              : marks.liaisons.length
          }
          awaitingEnd={!!(isIpa && dialog?.pronunciation && draft.start)}
          selection={
            (selectionText || (draft.start && !dialog?.pronunciation)) &&
            topTools.find((tool) => tool.key === "liaison")?.content
          }
          adjustment={
            selectedLiaisonIndex !== undefined &&
            brush.kind === "liaison-adjust"
              ? topTools.find((tool) => tool.key === "liaison-adjust")?.content
              : undefined
          }
          resetLiaison={resetLiaison}
          onRemoveLiaison={onRemoveLiaison}
        >
          {strip}
        </DialogTextPanel>
        <div
          className="tsz-ve-dialog-options"
          role={pauseInSettings ? "group" : undefined}
          aria-label={pauseInSettings ? t("voice_settings") : undefined}
        >
          {lowerTools}
        </div>
      </>
    );
  }
  return (
    <div className="tsz-ve-markup">
      {!hideTextEditor && (
        <>
          <div
            className={`tsz-ve-top-tools${selectionMode ? " is-selection" : ""}`}

            role="toolbar"
            aria-label={t("annotation_toolbar")}
          >
            {headerTools.length > 0 && (
              <div className="tsz-ve-primary-tools">
                {headerTools.map(renderTool)}
              </div>
            )}
            <div className="tsz-ve-toolbar-actions">
              <Tooltip
                title={
                  <>
                    <span>{t("undo")}</span>
                    <ShortcutHint shortcut="Z" />
                  </>
                }
              >
                <Button
                  size="small"
                  type="text"
                  className="tsz-ve-icon-button"
                  aria-label={t("previous_step")}
                  disabled={readOnly || !canUndo}
                  onClick={onUndo}
                  icon={<Undo2Icon />}
                />
              </Tooltip>
              <Tooltip title={t("redo")}>
                <Button
                  size="small"
                  type="text"
                  className="tsz-ve-icon-button"
                  aria-label={t("next_step")}
                  disabled={readOnly || !canRedo}
                  onClick={onRedo}
                  icon={<Redo2Icon />}
                />
              </Tooltip>
              <Tooltip title={t("clear_annotations")}>
                <Button
                  size="small"
                  type="text"
                  className="tsz-ve-icon-button"
                  aria-label={t("clear_annotations")}
                  disabled={readOnly || marked === 0}
                  onClick={onClearAll}
                  icon={<EraserIcon />}
                />
              </Tooltip>
            </div>
            {topTools.map((tool) => (
              <div
                key={tool.key}
                className="tsz-ve-tool-row"
                data-tool={tool.key}
              >
                {trigger(tool, tool.key !== "liaison-adjust")}
                {tool.content && (
                  <>
                    <span className="tsz-ve-toolbar-divider" aria-hidden />
                    <div className="tsz-ve-tool-content">{tool.content}</div>
                  </>
                )}
              </div>
            ))}
            {eraseTool && (
              <div className="tsz-ve-erase-action">
                <Tooltip
                  title={
                    composedMode || mode === "spelling"
                      ? t(
                          "enable_to_remove_existing_liaison_marks_or_pauses_by_clicking_them_click_ag"
                        )
                      : t(
                          "enable_to_remove_existing_liaison_marks_by_clicking_them_click_again_to_exi"
                        )
                  }
                >
                  {trigger(eraseTool, false)}
                </Tooltip>
              </div>
            )}
            {selectionMode &&
              brush.kind !== "liaison-adjust" &&
              (!grammarMode || !!text.trim() || contentReadOnly) &&
              mode !== "spelling-settings" &&
              (mode !== "voice-trial" ||
                tools.some((tool) => !tool.disabledReason)) && (
                <div className="tsz-ve-selection-status" role="status">
                  {contentReadOnly ? (
                    t(
                      "text_is_read_only_select_words_or_phrases_to_edit_their_links"
                    )
                  ) : brush.kind === "erase" ? (
                    composedMode || mode === "spelling" ? (
                      t(
                        "clear_mode_click_existing_liaison_marks_or_pauses_to_remove_them"
                      )
                    ) : (
                      t(
                        "clear_mode_click_existing_liaison_marks_to_remove_them"
                      )
                    )
                  ) : mode === "voice-trial" ? (
                    selectionText ? (
                      <>
                        {t("selected_2")} <strong>{selectionText}</strong>
                      </>
                    ) : (
                      t("select_text_to_set_its_reading")
                    )
                  ) : selectionText ? (
                    <>
                      {t("selected_3")} <strong>{selectionText}</strong>
                      {!grammarMode &&
                        t("selection_tools_suffix", {
                          tools: selectionToolsLabel
                        })}
                    </>
                  ) : grammarMode ? (
                    t("select_text_to_annotate")
                  ) : (
                    t("select_text_to_configure", { p0: selectionToolsLabel })
                  )}
                </div>
              )}
            {topTools.length === 0 &&
              !contentReadOnly &&
              mode !== "spelling-settings" &&
              mode !== "voice-trial" && (
                <div className="tsz-ve-top-hint">
                  {mode === "phoneme-settings"
                    ? t(
                        "select_gaps_in_the_form_spelling_to_add_pauses_edit_phoneme_text_in_the_ext"
                      )
                    : t(
                        "edit_text_directly_place_the_cursor_between_words_to_insert_a_pause"
                      )}
                </div>
              )}
          </div>
          <div className="tsz-ve-editing-area">
            {strip}
            {actions && <div className="tsz-ve-editor-actions">{actions}</div>}
          </div>
        </>
      )}
      {hideTextEditor && actions && (
        <div className="tsz-ve-editor-actions">{actions}</div>
      )}
      {lowerTools}
    </div>
  );
}
