import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { HttpError } from "@tsz/api-client";
import type { NextEquivalentCatalog } from "@tsz/types";
import { lexiconStudio } from "@/lib/auth";
import type { GenerationProps } from "../useEntryGeneration";
import type { YuqueDocument } from "./parseDocument";
import {
  buildImport,
  type Decisions,
  type ImportPlan,
  type ImportTarget
} from "./merge";
import type { YuqueLink } from "./source";
import type { yuqueMessages } from "./messages";

export type Importer = Omit<
  ImportTarget,
  "draft" | "catalog" | "sections" | "target" | "medium" | "tags"
> & { apply: (plan: ImportPlan) => void };
export type Loaded = {
  link: YuqueLink;
  doc: YuqueDocument;
  digest: string;
  tags?: NextEquivalentCatalog;
  tagError: boolean;
  snapshot: string;
};
type State = {
  link: YuqueLink;
  reading: boolean;
  loaded?: Loaded;
  error?: keyof typeof yuqueMessages;
};
function issue(e: unknown): keyof typeof yuqueMessages {
  if (e instanceof HttpError) {
    if (e.status === 403 || e.status === 401) return "y_forbidden";
    if (e.status === 404) return "y_unavailable";
    if (e.status === 413) return "y_large";
    if (e.status === 429) return "y_rate";
    switch (e.meta?.code) {
      case "yuque_not_public":
        return "y_private";
      case "yuque_not_found":
        return "y_notfound";
      case "yuque_invalid_url":
        return "y_invalid";
      case "yuque_format":
        return "y_format";
    }
  }
  return e instanceof RangeError
    ? "y_large"
    : e instanceof Error && e.message === "format"
      ? "y_format"
      : "y_failed";
}
export function useYuque(props: GenerationProps) {
  const [state, setState] = useState<State>();
  const [expanded, show] = useState(false);
  const [choices, decide] = useState<Decisions>({});
  const [applied, setApplied] = useState(false);
  const taken = useRef(false);
  const active = useRef<AbortController | null>(null);
  const {
    importer,
    catalog,
    sections,
    draft,
    medium,
    target,
    disabled,
    loadEquivalentCatalog
  } = props;
  const loaded = state?.loaded;
  const snapshot = JSON.stringify([
    props.entryId,
    props.revision,
    draft,
    props.contextVersion,
    sections,
    catalog?.catalog_version,
    medium,
    target,
    importer?.actor,
    importer?.scores,
    importer?.details,
    importer?.metadata,
    importer?.subtitles,
    importer?.formQuestions
  ]);
  const current = useRef(snapshot);
  useLayoutEffect(() => {
    current.current = snapshot;
  });
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    []
  );
  function reset() {
    active.current?.abort();
    active.current = null;
    setState(undefined);
    show(false);
    decide({});
    taken.current = false;
    setApplied(false);
  }
  async function read(link: YuqueLink, preview = true) {
    if (disabled || !importer) return;
    reset();
    const controller = new AbortController();
    active.current = controller;
    setState({ link, reading: true });
    try {
      const [data, parser, tags] = await Promise.all([
        lexiconStudio.yuque({ url: link.url }, controller.signal),
        import("./parseDocument"),
        importer.scores && loadEquivalentCatalog
          ? loadEquivalentCatalog().catch(() => undefined)
          : undefined
      ]);
      if (controller.signal.aborted) return;
      const doc = parser.parseDocument(data);
      const hash = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(data.body_html)
      );
      if (controller.signal.aborted) return;
      const digest = Array.from(new Uint8Array(hash), (v) =>
        v.toString(16).padStart(2, "0")
      ).join("");
      const next = {
        doc,
        digest,
        link,
        tags,
        tagError: !!(importer.scores && loadEquivalentCatalog && !tags),
        snapshot
      };
      setState({ link, reading: false, loaded: next });
      show(preview);
      return next;
    } catch (e) {
      if (!controller.signal.aborted)
        setState({ link, reading: false, error: issue(e) });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  const stale = !!loaded && loaded.snapshot !== snapshot;
  const plan = useMemo(() => {
    if (!loaded || stale || !importer || !catalog || applied) return;
    return buildImport(
      loaded.doc,
      loaded.link.url,
      {
        ...importer,
        draft,
        catalog,
        sections,
        target,
        medium,
        tags: loaded.tags
      },
      choices
    );
  }, [
    loaded,
    stale,
    importer,
    catalog,
    applied,
    draft,
    sections,
    target,
    medium,
    choices
  ]);
  function apply() {
    if (
      !plan ||
      !plan.changed ||
      plan.blocked ||
      !importer ||
      taken.current ||
      disabled ||
      !loaded ||
      current.current !== loaded.snapshot
    )
      return;
    taken.current = true;
    importer.apply(plan);
    setApplied(true);
    show(false);
  }
  function compare() {
    if (!loaded) return;
    decide({});
    taken.current = false;
    setApplied(false);
    setState({
      link: loaded.link,
      reading: false,
      loaded: { ...loaded, snapshot }
    });
  }
  return {
    state,
    loaded,
    expanded,
    show,
    reset,
    read,
    choices,
    decide,
    plan,
    apply,
    applied,
    stale,
    compare,
    enabled: !!importer
  };
}
export type YuqueController = ReturnType<typeof useYuque>;
