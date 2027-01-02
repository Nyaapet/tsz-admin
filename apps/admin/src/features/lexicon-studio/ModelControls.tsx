import { useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Slider } from "@nyaapet/ui/admin/forms";
import { Popover } from "@nyaapet/ui/admin/overlays";
import { useStudioT } from "./messages";
import type { StudioSelection } from "./usage";

const models = {
  "deepseek-flash": "Flash",
  "deepseek-v4-pro": "V4 Pro"
} as const;
const levels = ["none", "low", "high", "max"] as const;

export function ModelControls({
  value,
  disabled,
  change
}: {
  value: StudioSelection;
  disabled: boolean;
  change: (value: StudioSelection) => void;
}) {
  const t = useStudioT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const labels = {
    none: t("effortNone"),
    low: t("effortLow"),
    high: t("effortHigh"),
    max: t("effortMax")
  };
  const summary =
    "DeepSeek " + models[value.model] + " · " + labels[value.reasoningEffort];
  function setEffort(reasoningEffort: StudioSelection["reasoningEffort"]) {
    change({ ...value, reasoningEffort });
  }

  return (
    <Popover
      trigger="click"
      placement="topLeft"
      fresh
      destroyOnHidden
      disabled={disabled}
      open={open && !disabled}
      onOpenChange={(next) => {
        if (!next && panel.current?.contains(document.activeElement))
          trigger.current?.focus({ preventScroll: true });
        setOpen(next);
      }}
      content={
        <div
          ref={panel}
          className="studio-model-panel"
          onBlur={(e) => {
            if (
              e.relatedTarget &&
              e.relatedTarget !== trigger.current &&
              !e.currentTarget.contains(e.relatedTarget)
            )
              setOpen(false);
          }}
        >
          <div className="studio-model-heading">{t("studioModel")}</div>
          {(["deepseek-flash", "deepseek-v4-pro"] as const).map((model) => (
            <Button
              key={model}
              type="text"
              block
              className="studio-model-option"
              autoFocus={value.model === model}
              aria-pressed={value.model === model}
              onClick={() => change({ ...value, model })}
            >
              {"DeepSeek " + models[model]}
              {value.model === model && <Check aria-hidden="true" size={16} />}
            </Button>
          ))}
          <small>{t("proHint")}</small>
          <div className="studio-effort">
            <div className="studio-model-heading">
              {t("effort")}
              <strong>{labels[value.reasoningEffort]}</strong>
            </div>
            <div className="studio-effort-track">
              <Slider
                ariaLabelForHandle={
                  t("effort") + " · " + labels[value.reasoningEffort]
                }
                value={levels.indexOf(value.reasoningEffort)}
                onChange={(index) => setEffort(levels[index]!)}
                min={0}
                max={levels.length - 1}
                step={1}
              />
            </div>
            <div className="studio-effort-labels">
              {levels.map((level) => (
                <Button
                  type="text"
                  size="small"
                  key={level}
                  tabIndex={-1}
                  aria-pressed={value.reasoningEffort === level}
                  onClick={() => setEffort(level)}
                >
                  {labels[level]}
                </Button>
              ))}
            </div>
          </div>
        </div>
      }
    >
      <Button
        ref={trigger}
        type="text"
        className="studio-model-trigger"
        aria-label={t("studioModel") + " · " + summary}
        title={t("studioModel") + " / " + t("effort")}
        disabled={disabled}
      >
        <span>
          <span className="studio-model-provider">DeepSeek </span>
          {models[value.model]}
          {value.reasoningEffort !== "none" &&
            " · " + labels[value.reasoningEffort]}
        </span>
        <ChevronDown aria-hidden="true" size={14} />
      </Button>
    </Popover>
  );
}
