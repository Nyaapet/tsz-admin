import type { ComponentProps, ReactNode } from "react";
import { ArrowUp, Square } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { ContextButton } from "./ContextButton";
import { ModelControls } from "./ModelControls";
import { useStudioT } from "./messages";

export function StudioComposerBar({
  children,
  model,
  context,
  running,
  stop,
  submit,
  disabled,
  label
}: {
  children: ReactNode;
  model: ComponentProps<typeof ModelControls>;
  context?: ComponentProps<typeof ContextButton>;
  running: boolean;
  stop: () => void;
  submit: () => void;
  disabled: boolean;
  label?: string;
}) {
  const t = useStudioT();
  return (
    <div className="studio-bar">
      {children}
      <ModelControls {...model} />
      <div className="studio-submit">
        {context && <ContextButton {...context} />}
        {running ? (
          <Button className="studio-send" icon={<Square />} onClick={stop}>
            {t("stop")}
          </Button>
        ) : (
          <Button
            className="studio-send"
            icon={<ArrowUp />}
            aria-label={label ? undefined : t("send")}
            title={label ? undefined : t("send")}
            onClick={submit}
            disabled={disabled}
          >
            {label}
          </Button>
        )}
      </div>
    </div>
  );
}
