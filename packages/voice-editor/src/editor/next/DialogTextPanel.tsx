import {
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { createPortal } from "react-dom";
import { OverlayLayer } from "@tsz/ui/admin/overlays";
import { Popover, PopoverContent, PopoverArrow } from "@tsz/ui/components";
import { Button } from "@tsz/ui/admin/display";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  Redo2Icon,
  Undo2Icon,
  Trash2Icon,
  MoveIcon
} from "lucide-react";
import { useVoiceEditorTranslation } from "../i18n";
import type { MarkupPanelProps } from "./MarkupPanel";
import { LiaisonIcon } from "./ToolPanels";
import { usesCompactPronunciation } from "../dialog";
import "./dialogText.css";

const common = ["ə", "æ", "ɪ", "ʌ", "ɑː", "ɔː", "ʊ", "ŋ", "θ", "ð"];
const extra = [
  "ɡ",
  "ʃ",
  "ʒ",
  "ɜː",
  "ɒ",
  "ɛ",
  "eɪ",
  "aɪ",
  "ɔɪ",
  "əʊ",
  "aʊ",
  "ɪə",
  "eə",
  "ʊə",
  "iː",
  "uː",
  "tʃ",
  "dʒ",
  "ˈ",
  "ˌ",
  "ː"
];

type Props = Pick<
  MarkupPanelProps,
  | "selectionToolsRef"
  | "actions"
  | "onUndo"
  | "onRedo"
  | "canUndo"
  | "canRedo"
  | "onOpenToolChange"
  | "onTextChange"
  | "readOnly"
  | "textReadOnly"
  | "text"
  | "onRemoveLiaison"
  | "resetLiaison"
> & {
  historyHost?: HTMLElement | null;
  inlineHistory?: boolean;
  settings: boolean;
  phonetic: boolean;
  clear?: ReactNode;
  toolbar?: ReactNode;
  annotation?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  count?: number;
  selection?: ReactNode;
  adjustment?: ReactNode;
};

export function DialogTextPanel({
  selectionToolsRef,
  settings,
  phonetic,
  clear,
  toolbar,
  annotation,
  hint,
  children,
  historyHost,
  inlineHistory,
  actions,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onOpenToolChange,
  onTextChange,
  readOnly,
  textReadOnly,
  text,
  count,
  selection,
  adjustment,
  resetLiaison,
  onRemoveLiaison
}: Props) {
  const { t } = useVoiceEditorTranslation();
  const [expanded, setExpanded] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const [dialogContainer, setDialogContainer] = useState<HTMLElement>();
  const input = () => container.current?.querySelector("textarea");
  const selectionId = useId();
  const [dismissed, setDismissed] = useState(false);
  const showSelection = Boolean(
    !dismissed && !readOnly && !adjustment && (annotation || selection)
  );
  const layer = useContext(OverlayLayer);
  const adjusting = Boolean(adjustment);
  useLayoutEffect(() => {
    setDialogContainer(
      container.current?.closest<HTMLElement>('[role="dialog"]') ?? undefined
    );
  }, []);
  useLayoutEffect(() => {
    // 成线后收起原生选区，避免下一次输入覆盖刚刚标记的文字。
    const field = container.current?.querySelector("textarea");
    if (adjusting && field && field.selectionStart !== field.selectionEnd)
      field.setSelectionRange(field.selectionEnd, field.selectionEnd);
  }, [adjusting]);
  const insertion = useRef<{ value: string; caret: number } | null>(null);
  useLayoutEffect(() => {
    const field = container.current?.querySelector("textarea");
    if (field && !field.readOnly) field.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    const pending = insertion.current;
    insertion.current = null;
    if (pending?.value === text)
      input()?.setSelectionRange(pending.caret, pending.caret);
  });
  function insert(symbol: string) {
    const field = input();
    if (!field || field.readOnly) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const value = text.slice(0, start) + symbol + text.slice(end);
    field.focus({ preventScroll: true });
    if (value === text) {
      field.setSelectionRange(start + symbol.length, start + symbol.length);
      return;
    }
    insertion.current = { value, caret: start + symbol.length };
    onTextChange(value, false);
  }
  function finish() {
    onOpenToolChange("text");
    const field = input();
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(field.selectionEnd, field.selectionEnd);
  }
  const history = (
    <span
      className="tsz-ve-ipa-history"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Button
        type="text"
        size="small"
        title={t("undo")}
        aria-label={t("previous_step")}
        disabled={readOnly || !canUndo}
        onClick={onUndo}
        icon={<Undo2Icon />}
      />
      <Button
        type="text"
        size="small"
        title={t("redo")}
        aria-label={t("next_step")}
        disabled={readOnly || !canRedo}
        onClick={onRedo}
        icon={<Redo2Icon />}
      />
      {clear}
    </span>
  );
  const symbolButton = (symbol: string) => (
    <Button
      key={symbol}
      size="small"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => insert(symbol)}
    >
      {symbol}
    </Button>
  );
  return (
    <div
      ref={container}
      data-compact={
        phonetic && usesCompactPronunciation(text) ? true : undefined
      }
      className={`tsz-ve-dialog-editor tsz-ve-editing-area ${phonetic ? "tsz-ve-ipa" : "tsz-ve-prose"}`}
    >
      {!inlineHistory &&
        (historyHost ? createPortal(history, historyHost) : history)}
      {toolbar && (
        <div
          className="tsz-ve-dialog-tools"
          role={inlineHistory ? "group" : undefined}
          aria-label={inlineHistory ? t("text_editing_tools") : undefined}
        >
          {toolbar}
          {inlineHistory && history}
        </div>
      )}
      <div
        className={
          settings ? "tsz-ve-ipa-stage tsz-ve-sound-stage" : "tsz-ve-ipa-stage"
        }
      >
        {!readOnly && hint !== null && (
          <div
            className={
              settings ? "tsz-ve-top-tools tsz-ve-ipa-hint" : "tsz-ve-ipa-hint"
            }
          >
            {adjustment ? (
              <>
                <MoveIcon size={15} />
                {t("ipa_adjust_hint")}
              </>
            ) : (
              (hint ?? t("ipa_select_hint"))
            )}
          </div>
        )}
        <Popover
          open={showSelection}
          onOpenChange={(open) => setDismissed(!open)}
        >
          <div
            onFocusCapture={() => setDismissed(false)}
            onPointerDownCapture={() => setDismissed(false)}
          >
            {children}
          </div>
          <PopoverContent
            role="group"
            data-admin-floating=""
            className="tsz-ve-selection-popover"
            container={dialogContainer}
            collisionBoundary={dialogContainer}
            style={{ zIndex: layer + 60 }}
            side="bottom"
            sideOffset={6}
            onOpenAutoFocus={(event) => event.preventDefault()}
            onCloseAutoFocus={(event) => event.preventDefault()}
            onEscapeKeyDown={(event) => {
              // 清空选区即可关闭，避免把同一输入框后续的键盘选区也隐藏。
              event.preventDefault();
              finish();
            }}
            onInteractOutside={(event) => {
              const target = event.target;
              if (
                target instanceof Element &&
                (container.current?.contains(target) ||
                  target.closest("[data-admin-floating]"))
              )
                event.preventDefault();
            }}
          >
            <PopoverArrow width={14} height={7} />
            <div
              ref={selectionToolsRef}
              id={selectionId}
              className="tsz-ve-ipa-selection"
            >
              {annotation}
              {selection}
            </div>
          </PopoverContent>
        </Popover>
        {!readOnly && (
          <div
            role="toolbar"
            aria-label={t("annotation_toolbar")}
            aria-owns={showSelection ? selectionId : undefined}
          >
            {adjustment}
            {count !== undefined && (
              <div className="tsz-ve-ipa-actions">
                <span>
                  <LiaisonIcon />
                  {t("ipa_count", { p0: count })}
                </span>
                {adjustment ? (
                  <>
                    {resetLiaison}
                    <Button
                      danger
                      type="text"
                      size="small"
                      icon={<Trash2Icon />}
                      onClick={onRemoveLiaison}
                    >
                      {t("ipa_remove")}
                    </Button>
                    <Button type="link" size="small" onClick={finish}>
                      {t("ipa_done")}
                    </Button>
                  </>
                ) : count > 0 && !selection ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => onOpenToolChange("liaison-adjust")}
                  >
                    {t("adjust_liaison_arc")}
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>
      {phonetic && !readOnly && !textReadOnly && (
        <div className="tsz-ve-ipa-keys">
          <span>{t("ipa_common")}</span>
          {common.map(symbolButton)}
          <Button
            size="small"
            className="tsz-ve-ipa-expand"
            aria-expanded={expanded}
            icon={expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
            onClick={() => setExpanded(!expanded)}
          >
            {t(expanded ? "ipa_less" : "ipa_more")}
          </Button>
          {expanded && <div>{extra.map(symbolButton)}</div>}
        </div>
      )}
      {actions &&
        (historyHost ? (
          actions
        ) : (
          <div className="tsz-ve-editor-actions">{actions}</div>
        ))}
    </div>
  );
}
