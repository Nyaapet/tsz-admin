import { useId } from "react";
import { LockKeyholeIcon } from "lucide-react";
import { Segmented } from "@nyaapet/ui/admin/forms";
import type { Dialect } from "@tsz/types";
import { useLexiconEditorTranslation } from "../../i18n/editor";

export function ActualPronunciationHeading({
  actualSpelling,
  pronunciationIndex,
  dialect,
  accentLocked,
  disabled,
  onSwitch
}: {
  actualSpelling?: string;
  pronunciationIndex?: number;
  dialect?: Dialect;
  accentLocked: boolean;
  disabled?: boolean;
  onSwitch?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const hintId = useId();
  if (!actualSpelling && !dialect) return null;
  return (
    <div className="ipa-context">
      <div className="ipa-word">
        {actualSpelling && (
          <strong className="tsz-words">{actualSpelling}</strong>
        )}
        {pronunciationIndex && (
          <span>{t("ipa_ordinal", { index: pronunciationIndex })}</span>
        )}
      </div>
      {onSwitch ? (
        <div className="ipa-accents">
          {accentLocked && <small id={hintId}>{t("forms_switch_hint")}</small>}
          <Segmented
            variant="surface"
            aria-label={t("forms_dialect")}
            aria-describedby={accentLocked ? hintId : undefined}
            value={dialect}
            disabled={accentLocked || disabled}
            options={(["uk", "us"] as const).map((side) => ({
              value: side,
              label: (
                <span className="ipa-accent" data-accent={side}>
                  {accentLocked && side !== dialect ? (
                    <LockKeyholeIcon size={14} aria-hidden />
                  ) : (
                    <i aria-hidden />
                  )}
                  {t(side === "uk" ? "dialect_uk" : "dialect_us")}
                </span>
              )
            }))}
            onChange={onSwitch}
          />
        </div>
      ) : (
        dialect && (
          <span className="ipa-accent" data-accent={dialect}>
            {t(
              dialect === "uk"
                ? "dialect_uk"
                : dialect === "us"
                  ? "dialect_us"
                  : "common"
            )}
          </span>
        )
      )}
    </div>
  );
}
