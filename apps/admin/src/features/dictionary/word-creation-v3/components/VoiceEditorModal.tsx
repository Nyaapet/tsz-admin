import type { ModalProps } from "@nyaapet/ui/admin/overlays";
import {
  type PronunciationDialog,
  useFormDialogFocus,
  VoiceDialog
} from "@tsz/voice-editor/dialog";
import { LexiconEditorModal } from "../../LexiconEditorModal";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";

export function VoiceEditorModal({
  title,
  pronunciation,
  formSettings = false,
  entryText = false,
  children,
  renderEditorFooter,
  ...props
}: Omit<ModalProps, "footer"> & {
  pronunciation?: PronunciationDialog;
  formSettings?: boolean;
  /** 词义页的通栏正文与词形配音共用工具栏和音色目录。 */
  entryText?: boolean;
  renderEditorFooter?: (actions: ReactNode) => ReactNode;
}) {
  const studio = formSettings || entryText;
  useFormDialogFocus((studio || !!pronunciation) && !!props.open);
  const [history, setHistory] = useState<HTMLDivElement | null>(null);
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  }>(null);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = {
      x: drag.current.left + event.clientX - drag.current.x,
      y: drag.current.top + event.clientY - drag.current.y
    };
    const rect = event.currentTarget.getBoundingClientRect();
    next.x = Math.min(
      window.innerWidth - rect.right + position.x,
      Math.max(position.x - rect.left, next.x)
    );
    next.y = Math.min(
      window.innerHeight - rect.bottom + position.y,
      Math.max(position.y - rect.top, next.y)
    );
    setPosition(next);
  };
  const controls = <div ref={setActions} className="lexicon-dialog-actions" />;
  return (
    <LexiconEditorModal
      width={960}
      destroyOnHidden
      mask={{ closable: false }}
      footer={renderEditorFooter ? renderEditorFooter(controls) : controls}
      {...props}
      className={[
        props.className,
        studio && "forms-voice-modal",
        entryText && "forms-pool-modal meaning-voice-modal"
      ]
        .filter(Boolean)
        .join(" ")}
      title={
        <div
          className="lexicon-dialog-grip"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              x: event.clientX,
              y: event.clientY,
              left: position.x,
              top: position.y
            };
          }}
          onPointerMove={move}
          onPointerUp={() => {
            drag.current = null;
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          {title}
        </div>
      }
      afterClose={() => {
        setPosition({ x: 0, y: 0 });
        props.afterClose?.();
      }}
      modalRender={(node) => (
        <div
          style={{ transform: `translate(${position.x}px, ${position.y}px)` }}
        >
          {node}
        </div>
      )}
    >
      <div ref={setHistory} className="lexicon-dialog-history" />
      <VoiceDialog.Provider
        value={{ history, actions, formSettings: studio, pronunciation }}
      >
        {children}
      </VoiceDialog.Provider>
    </LexiconEditorModal>
  );
}
