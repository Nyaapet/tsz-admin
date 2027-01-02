import { Button } from "@nyaapet/ui/admin/display";
import type { NextStudioContext, NextStudioEstimate } from "@tsz/types";
import { useStudioT } from "./messages";

export function ContextButton({
  estimate,
  last,
  disabled,
  inspect
}: {
  estimate?: NextStudioEstimate;
  last?: NextStudioContext;
  disabled: boolean;
  inspect: () => void;
}) {
  const t = useStudioT();
  const report = estimate ?? last;
  const windowTokens = estimate?.window_tokens ?? 1_048_576;
  const fraction = report ? report.sent_tokens / windowTokens : 0;
  const percent =
    fraction > 0 && fraction < 0.01
      ? "<1%"
      : fraction.toLocaleString(undefined, {
          style: "percent",
          maximumFractionDigits: 0
        });
  const hint = report
    ? (estimate ? t("budget") : t("lastEstimate")) +
      " · " +
      report.sent_tokens.toLocaleString() +
      " / " +
      windowTokens.toLocaleString() +
      " token" +
      (report.compressed ? " · " + t("compressedInput") : "")
    : t("estimate");
  return (
    <Button
      type="text"
      className="studio-context-meter"
      aria-label={t("estimate")}
      aria-description={hint}
      title={hint}
      data-warning={!!report && report.input_tokens >= windowTokens * 0.8}
      disabled={disabled}
      onClick={inspect}
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" strokeWidth="2.5">
        <circle cx="10" cy="10" r="8" stroke="currentColor" opacity=".45" />
        {fraction > 0 && (
          <circle
            cx="10"
            cy="10"
            r="8"
            stroke="currentColor"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray={Math.min(fraction * 100, 100) + " 100"}
            transform="rotate(-90 10 10)"
          />
        )}
      </svg>
      <span>{report ? percent : t("contextShort")}</span>
    </Button>
  );
}
