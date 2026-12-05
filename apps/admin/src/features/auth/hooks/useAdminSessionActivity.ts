import { useEffect } from "react";
import { recordAdminSessionActivity } from "@/lib/auth";

const reportIntervalMs = 15_000;
const interactionEvents = ["pointerdown", "keydown", "input", "wheel"] as const;

export function useAdminSessionActivity(accountId: string | undefined) {
  useEffect(() => {
    if (!accountId) return;
    let nextReportAt = 0;
    const onInteraction = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== "visible") return;
      const now = performance.now();
      if (now < nextReportAt) return;
      nextReportAt = now + reportIntervalMs;
      void recordAdminSessionActivity();
    };
    for (const event of interactionEvents) {
      document.addEventListener(event, onInteraction, {
        capture: true,
        passive: true
      });
    }
    return () => {
      for (const event of interactionEvents) {
        document.removeEventListener(event, onInteraction, true);
      }
    };
  }, [accountId]);
}
