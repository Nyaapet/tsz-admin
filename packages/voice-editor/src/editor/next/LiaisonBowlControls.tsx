import { VoiceDialog } from "../dialog";
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type RefObject
} from "react";
import type { LiaisonBowl } from "@tsz/types";
import { Button } from "@nyaapet/ui/admin/display";
import { Input, Segmented, Slider } from "@nyaapet/ui/admin/forms";
import { useVoiceEditorTranslation } from "../i18n";
import type { LiaisonArc } from "@nyaapet/tsz-frontend-core/voice/marks/liaisonGeometry";
import type {
  BowlTarget,
  BowlView
} from "@nyaapet/tsz-frontend-core/voice/marks/liaisonBowl";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  MinusIcon,
  PlusIcon
} from "lucide-react";
import { bowlAdjustment, recommendedBowl } from "./bowlAdjustment";

function displayPixels(value: number, min: number, max: number) {
  const rounded = Number(value.toFixed(1));
  if (rounded !== 0 && rounded >= min && rounded <= max) return rounded;
  // Preserve small adjustments and avoid displaying a number outside the range.
  const precise = Number(value.toFixed(4));
  return precise >= min && precise <= max
    ? precise
    : Math.trunc(value * 10_000) / 10_000;
}

type AdjustmentInputRef = RefObject<ComponentRef<typeof Input> | null>;

function LiaisonAdjustmentInput({
  value,
  unit,
  min,
  max,
  label,
  disabled,
  inputRef,
  onCommit
}: {
  value: number;
  unit: "%" | "px";
  min: number;
  max: number;
  label: string;
  disabled: boolean;
  inputRef?: AdjustmentInputRef;
  onCommit: (value: number) => void;
}) {
  const { t } = useVoiceEditorTranslation();
  const localRef = useRef<ComponentRef<typeof Input>>(null);
  const [draft, setDraft] = useState<string>();
  const text = draft?.trim() ?? "";
  const pixels = unit === "px";
  const pattern = pixels ? /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u : /^[+-]?\d+$/u;
  const next = pattern.test(text) ? Number(text) : NaN;
  const valid = next >= min && next <= max;
  const incomplete = (pixels ? /^[+-]?\.?$/u : /^[+-]?$/u).test(text);
  const invalid = !incomplete && !valid;
  const range = pixels
    ? t("bowl_tip_range", { min, max })
    : t("bowl_curve_range");

  useEffect(() => {
    const input = localRef.current;
    if (!input) return;
    const cancelDraft = () => setDraft(undefined);
    input.addEventListener("tsz-cancel-draft", cancelDraft);
    return () => input.removeEventListener("tsz-cancel-draft", cancelDraft);
  }, []);

  function commit() {
    setDraft(undefined);
    if (!disabled && valid && next !== value) onCommit(next);
  }

  return (
    <Input
      ref={localRef}
      onFocus={() => {
        if (inputRef) inputRef.current = localRef.current;
      }}
      className="tsz-ve-bowl-input"
      size="small"
      aria-label={label}
      aria-description={range}
      aria-invalid={invalid || undefined}
      title={range}
      status={invalid ? "error" : undefined}
      disabled={disabled}
      value={draft ?? String(value)}
      suffix={<span aria-hidden="true">{unit}</span>}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape" && draft !== undefined) {
          event.preventDefault();
          event.stopPropagation();
          setDraft(undefined);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!invalid) commit();
        } else if (event.key === "Escape" && draft !== undefined) {
          event.stopPropagation();
          setDraft(undefined);
        }
      }}
    />
  );
}

interface Props {
  compact?: boolean;
  bowl?: LiaisonBowl;
  preview?: LiaisonBowl;
  arc?: LiaisonArc;
  target: BowlTarget;
  disabled: boolean;
  inputRef?: AdjustmentInputRef;
  onTarget: (target: BowlTarget) => void;
  onPreview: (bowl: LiaisonBowl | undefined) => void;
  onCommit: (bowl: LiaisonBowl) => void;
}
export function LiaisonBowlControls(props: Props) {
  const inPronunciation = !!useContext(VoiceDialog)?.pronunciation;
  const { compact, arc, bowl, preview, target, disabled, onCommit, onTarget } =
    props;
  const { t } = useVoiceEditorTranslation();
  const [group, setGroup] = useState<"vertical" | "horizontal">("vertical");
  const [selectedTarget, setSelectedTarget] = useState<BowlTarget>(target);
  useEffect(() => setSelectedTarget(target), [target]);
  const view = arc?.pose?.(preview ?? bowl ?? {}).view;
  const targets = [
    { value: "left_tip_pct", label: t("bowl_left") },
    { value: "left_tip_x_pct", label: t("bowl_left_horizontal") },
    { value: "curve_pct", label: t("bowl_curve") },
    { value: "apex_pct", label: t("bowl_apex") },
    { value: "right_tip_pct", label: t("bowl_right") },
    { value: "right_tip_x_pct", label: t("bowl_right_horizontal") }
  ] as const;

  const groupTargets = targets.filter((item) =>
    group === "vertical"
      ? item.value === "left_tip_pct" ||
        item.value === "curve_pct" ||
        item.value === "right_tip_pct"
      : item.value === "left_tip_x_pct" ||
        item.value === "apex_pct" ||
        item.value === "right_tip_x_pct"
  );
  const visibleTarget = compact
    ? groupTargets.some((item) => item.value === selectedTarget)
      ? selectedTarget
      : groupTargets[1]!.value
    : target;
  const blocked = bowlAdjustment(view, visibleTarget).blocked;
  const ranges = compact
    ? groupTargets.filter((item) => item.value === visibleTarget)
    : targets.filter((x) => x.value === target);
  const controls = ranges.map((item) => (
    <BowlRange
      key={item.value}
      {...props}
      view={view}
      target={item.value}
      label={item.label}
    />
  ));
  return (
    <div className={compact ? "tsz-ve-precision" : "tsz-ve-bowl-controls"}>
      {!compact && (
        <Segmented<BowlTarget>
          size="small"
          value={target}
          options={targets}
          disabled={disabled}
          onChange={onTarget}
        />
      )}
      {inPronunciation && <span>{t("ipa_direction")}</span>}
      {compact && (
        <Segmented<"vertical" | "horizontal">
          className="tsz-ve-precision-tabs"
          aria-label={inPronunciation ? t("ipa_direction") : undefined}
          size="small"
          value={group}
          options={[
            { value: "vertical", label: t("bowl_vertical") },
            { value: "horizontal", label: t("bowl_horizontal") }
          ]}
          disabled={disabled}
          onChange={(next) => {
            setGroup(next);
            const defaultTarget =
              next === "vertical" ? "curve_pct" : "apex_pct";
            setSelectedTarget(defaultTarget);
            onTarget(defaultTarget);
          }}
        />
      )}
      {inPronunciation && <span>{t("ipa_target")}</span>}
      {compact && (
        <Segmented<BowlTarget>
          className="tsz-ve-precision-objects"
          aria-label={inPronunciation ? t("ipa_target") : undefined}
          size="small"
          value={visibleTarget}
          options={groupTargets}
          disabled={disabled}
          onChange={(next) => {
            setSelectedTarget(next);
            onTarget(next);
          }}
        />
      )}
      {inPronunciation && <span>{t("ipa_offset")}</span>}
      <div className={compact ? "tsz-ve-precision-ranges" : undefined}>
        {controls}
      </div>
      {!compact && (
        <BowlReset disabled={disabled} bowl={bowl} onCommit={onCommit} />
      )}
      {(arc?.split || (view && blocked && !disabled) || !bowl) && (
        <span className="tsz-ve-bowl-note">
          {arc?.split
            ? t("bowl_wrap")
            : view && blocked
              ? t("bowl_no_room")
              : t("bowl_legacy")}
        </span>
      )}
    </div>
  );
}

export function BowlReset({
  bowl,
  disabled,
  onCommit,
  compact,
  arc
}: Pick<Props, "bowl" | "disabled" | "onCommit" | "compact" | "arc">) {
  const { t } = useVoiceEditorTranslation();
  const defaults = compact ? recommendedBowl(arc) : {};
  const unchanged =
    bowl &&
    !bowl.curve_pct &&
    !bowl.apex_pct &&
    (bowl.left_tip_x_pct ?? 0) === (defaults.left_tip_x_pct ?? 0) &&
    (bowl.right_tip_x_pct ?? 0) === (defaults.right_tip_x_pct ?? 0) &&
    (bowl.left_tip_pct ?? 0) === (defaults.left_tip_pct ?? 0) &&
    (bowl.right_tip_pct ?? 0) === (defaults.right_tip_pct ?? 0);
  return (
    <Button
      size="small"
      type={compact ? "text" : "default"}
      disabled={disabled || unchanged || (compact && !arc?.pose)}
      onClick={() => onCommit(defaults)}
    >
      {bowl ? (compact ? t("ipa_reset") : t("bowl_reset")) : t("bowl_use")}
    </Button>
  );
}

function BowlRange({
  bowl,
  preview,
  arc,
  target,
  disabled,
  inputRef,
  onPreview,
  onCommit,
  label,
  view,
  compact
}: Props & { label: string; view?: BowlView }) {
  const { t } = useVoiceEditorTranslation();
  const value = preview ?? bowl ?? {};
  const n = value[target] ?? 0;
  const curve = target === "curve_pct";
  const horizontal =
    target === "apex_pct" ||
    target === "left_tip_x_pct" ||
    target === "right_tip_x_pct";
  const point =
    target === "left_tip_x_pct"
      ? t("bowl_left")
      : target === "right_tip_x_pct"
        ? t("bowl_right")
        : label;
  const moveLeft = t("bowl_move_left", { target: point });
  const moveRight = t("bowl_move_right", { target: point });

  const {
    tip,
    min,
    max,
    inputMin,
    inputMax,
    percent,
    blocked: unavailable
  } = bowlAdjustment(view, target);
  const blocked = disabled || unavailable;
  const retainedValue =
    n === 0 ? t("bowl_recommended") : `${n > 0 ? "+" : ""}${n}%`;

  function commitInput(next: number) {
    if (slide.current || blocked) return;
    const pct = percent(next);
    if (pct !== (bowl?.[target] ?? 0)) onCommit({ ...bowl, [target]: pct });
  }
  const step = (direction: number) => {
    const increase = direction > 0;
    const name = horizontal
      ? increase
        ? moveRight
        : moveLeft
      : curve
        ? t(increase ? "bowl_rounder" : "bowl_flatter")
        : t(increase ? "ipa_raise" : "ipa_lower", { target: label });
    const [decreaseIcon, increaseIcon] = horizontal
      ? ([ArrowLeftIcon, ArrowRightIcon] as const)
      : curve
        ? ([MinusIcon, PlusIcon] as const)
        : ([ArrowDownIcon, ArrowUpIcon] as const);
    const Icon = increase ? increaseIcon : decreaseIcon;
    return (
      <Button
        type="text"
        size="small"
        aria-label={name}
        title={name}
        icon={<Icon />}
        disabled={blocked || (increase ? n >= max : n <= min)}
        onClick={() =>
          commitInput((tip?.delta ?? n) + direction * (tip ? 1 : 5))
        }
      />
    );
  };
  const slide = useRef<
    { id: number; latest?: LiaisonBowl; cancelled?: boolean } | undefined
  >(undefined);
  const cancel = () => {
    slide.current = undefined;
    onPreview(undefined);
  };
  function end(id: number) {
    if (slide.current?.id !== id) return;
    const latest = slide.current.cancelled ? undefined : slide.current.latest;
    cancel();
    if (latest && !blocked && (latest[target] ?? 0) !== (bowl?.[target] ?? 0))
      onCommit(latest);
  }
  return (
    <div
      className="tsz-ve-bowl-range"
      onPointerDownCapture={(e) => {
        if (!(e.target as Element).closest(".ui-slider")) return;
        if (blocked || e.button !== 0 || !e.isPrimary || slide.current) {
          e.stopPropagation();
          return;
        }
        inputRef?.current?.blur();
        slide.current = { id: e.pointerId };
      }}
      onPointerMoveCapture={(e) => {
        if (slide.current?.id !== e.pointerId) e.stopPropagation();
      }}
      onPointerUp={(e) => end(e.pointerId)}
      onLostPointerCapture={(e) => {
        if (slide.current?.id === e.pointerId) cancel();
      }}
      onPointerCancel={(e) => {
        if (slide.current?.id === e.pointerId) cancel();
      }}
      onKeyDown={(e) => {
        if (slide.current && e.key === "Escape") {
          e.stopPropagation();
          slide.current.cancelled = true;
          onPreview(undefined);
        }
      }}
    >
      <div className="tsz-ve-bowl-value">
        <span>{label}</span>
        {compact && step(-1)}
        {!arc?.split && (curve || horizontal || tip) ? (
          <LiaisonAdjustmentInput
            key={target}
            value={tip ? displayPixels(tip.delta, inputMin, inputMax) : n}
            unit={tip ? "px" : "%"}
            min={inputMin}
            max={inputMax}
            label={
              tip
                ? t("bowl_tip_pixels", { target: label })
                : curve
                  ? t("bowl_curve_percent")
                  : t("bowl_horizontal_percent", { target: point })
            }
            disabled={blocked}
            inputRef={inputRef}
            onCommit={commitInput}
          />
        ) : (
          <output>
            {arc?.split
              ? t("bowl_retained", { value: retainedValue })
              : retainedValue}
          </output>
        )}
        {compact && step(1)}
      </div>
      <Slider
        ariaLabelForHandle={label}
        min={min}
        max={max === min ? min + 1 : max}
        step={1}
        value={n}
        disabled={blocked}
        onChange={(next) => {
          if (blocked || slide.current?.cancelled) return;
          const updated = { ...value, [target]: next };
          if (slide.current) {
            slide.current.latest = updated;
            onPreview(updated);
          } else onCommit(updated);
        }}
      />
      {!compact && (
        <div className="tsz-ve-bowl-scale">
          <span>
            {horizontal
              ? moveLeft
              : curve
                ? t("bowl_flatter")
                : tip?.touchesInk
                  ? t("bowl_touch")
                  : t("bowl_lower")}
          </span>
          <span>{t("bowl_recommended")}</span>
          <span>
            {horizontal
              ? moveRight
              : curve
                ? t("bowl_rounder")
                : t("bowl_raise")}
          </span>
        </div>
      )}
    </div>
  );
}
