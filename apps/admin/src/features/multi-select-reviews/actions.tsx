import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { HttpError } from "@tsz/api-client";
import type {
  ReviewAction,
  PrivateReview,
  RecommendationFeedback
} from "@tsz/types";
import { Alert, Button } from "@tsz/ui/admin/display";
import { reviewQuestions } from "@/lib/auth";
import { useReviewText } from "./i18n";

export function Failure({
  error,
  retry,
  refresh
}: {
  error: unknown;
  retry: () => void;
  refresh?: () => void;
}) {
  const { t } = useReviewText();
  const stale =
    error instanceof HttpError &&
    [403, 404, 409].includes(error.status) &&
    refresh;
  return (
    <Alert
      type="error"
      showIcon
      title={stale ? t("conflict") : t("fail")}
      description={error instanceof Error ? error.message : undefined}
      action={
        <Button onClick={stale || retry}>
          {t(stale ? "refresh" : "retry")}
        </Button>
      }
    />
  );
}

export type Done = (record: PrivateReview) => void;
export function useReviewAction(batch: string, onDone: Done) {
  const lock = useRef(false);
  const seconds = useActiveSeconds();
  const mutation = useMutation({
    mutationFn: (op: ReviewAction & { request_id: string }) =>
      reviewQuestions(op, batch),
    retry: false,
    onSuccess: onDone,
    onSettled: () => {
      lock.current = false;
    }
  });
  function submit(action: ReviewAction) {
    if (lock.current) return;
    lock.current = true;
    const previous = mutation.variables;
    const request_id =
      previous &&
      JSON.stringify(
        { ...action, request_id: previous.request_id },
        omitTime
      ) === JSON.stringify(previous, omitTime)
        ? previous.request_id
        : newWordNodeId();
    if (previous && request_id === previous.request_id) {
      mutation.mutate(previous);
      return;
    }
    const timed =
      action.action === "save" ||
      action.action === "approve" ||
      action.action === "return";
    mutation.mutate({
      ...action,
      request_id,
      ...(timed ? { work_seconds: seconds() } : {})
    });
  }
  return {
    submit,
    busy: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
    retry: () => {
      if (mutation.variables) submit(mutation.variables);
    }
  };
}

export function useFeedback(
  batch: string,
  done: (op: RecommendationFeedback) => void,
  pending?: (busy: boolean) => void
) {
  const mutation = useMutation({
    mutationFn: (command: RecommendationFeedback & { request_id: string }) =>
      reviewQuestions(command, batch),
    onMutate: () => pending?.(true),
    onSettled: () => pending?.(false),
    onSuccess: (_, op) => done(op),
    retry: false
  });
  return {
    ...mutation,
    send: (op: RecommendationFeedback) =>
      mutation.mutate({ ...op, request_id: newWordNodeId() }),
    retry: () => {
      if (mutation.variables) mutation.mutate(mutation.variables);
    }
  };
}

function omitTime(key: string, value: unknown) {
  return key === "work_seconds" ? undefined : value;
}

function useActiveSeconds() {
  const duration = useRef(0);
  useEffect(() => {
    let last = performance.now();
    let active = last;
    let visible = !document.hidden;
    function accrue() {
      const now = performance.now();
      if (visible)
        duration.current += Math.max(0, Math.min(now, active + 60000) - last);
      last = now;
    }
    function touch() {
      accrue();
      active = performance.now();
    }
    function visibilityChanged() {
      accrue();
      visible = !document.hidden;
      if (visible) active = last;
    }
    const events = ["keydown", "pointerdown", "wheel", "input"];
    events.forEach((name) => document.addEventListener(name, touch));
    document.addEventListener("visibilitychange", visibilityChanged);
    const timer = window.setInterval(accrue, 1000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
      events.forEach((name) => document.removeEventListener(name, touch));
    };
  }, []);
  return () => Math.round(duration.current / 1000);
}
