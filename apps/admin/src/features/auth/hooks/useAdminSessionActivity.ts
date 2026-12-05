import { useEffect } from "react";
import { recordAdminSessionActivity } from "@/lib/auth";

const reportIntervalMs = 15_000;
const interactionEvents = ["pointerdown", "keydown", "input", "wheel"] as const;

export function useAdminSessionActivity(accountId: string | undefined) {
  useEffect(() => {
    if (!accountId) return;
    let nextReportAt = 0;
    let lastInteractionAt = 0;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    const report = (now: number) => {
      nextReportAt = now + reportIntervalMs;
      void recordAdminSessionActivity();
    };
    const onInteraction = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== "visible") return;
      const now = performance.now();
      lastInteractionAt = now;
      if (now >= nextReportAt) {
        clearTimeout(trailing);
        trailing = undefined;
        report(now);
      } else {
        trailing ??= setTimeout(() => {
          trailing = undefined;
          const current = performance.now();
          if (current - lastInteractionAt <= reportIntervalMs) report(current);
        }, nextReportAt - now);
      }
    };
    for (const event of interactionEvents) {
      document.addEventListener(event, onInteraction, {
        capture: true,
        passive: true
      });
    }
    return () => {
      clearTimeout(trailing);
      for (const event of interactionEvents) {
        document.removeEventListener(event, onInteraction, true);
      }
    };
  }, [accountId]);
}
