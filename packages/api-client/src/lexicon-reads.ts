import { exampleAssistant, exampleCapabilities } from "./example-assistant";
import { publicationPreviewWithReadiness } from "./publication-readiness";
import { formAssistant } from "./form-assistant";
import {
  ClientResponseError,
  createLexiconNextEndpoints,
  HttpError
} from "@nyaapet/tsz-frontend-core/api-client";
import type { NextCapabilities, NextPublicationState } from "@tsz/types";
import type { HttpClient } from "./http";

type Revision = { id: string; revision: number };
export type PublicationSummary = Pick<
  NextPublicationState,
  "entry_id" | "lifecycle_revision" | "status" | "has_unpublished_changes"
> & { current: Revision | null };
export type EntryState = PublicationSummary & {
  medium_locale: string;
  revision: number;
  sentence_revisions?: Revision[];
};

function validRevision(value: Revision) {
  return (
    typeof value?.id === "string" &&
    value.id.length > 0 &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0
  );
}

async function readEntryStates(
  http: HttpClient,
  ids: readonly string[],
  sentences = false
): Promise<EntryState[] | undefined> {
  const query = new URLSearchParams({ entry_ids: ids.join(",") });
  if (sentences) query.set("include_sentences", "true");
  let result;
  try {
    result = await http.get<{ items: EntryState[] }>(
      `/lexicon-next/workspace/entry-states?${query}`
    );
  } catch (error) {
    // A deployment without this route still supports the original full reads.
    if (error instanceof HttpError && error.status === 404) return undefined;
    throw error;
  }
  const seen = new Set<string>();
  if (
    !Array.isArray(result?.items) ||
    result.items.some((row) => {
      if (!row || !ids.includes(row.entry_id) || seen.has(row.entry_id))
        return true;
      seen.add(row.entry_id);
      const versions = row.sentence_revisions;
      return (
        !["draft", "published", "archived"].includes(row.status) ||
        typeof row.medium_locale !== "string" ||
        typeof row.has_unpublished_changes !== "boolean" ||
        !Number.isSafeInteger(row.revision) ||
        row.revision < 1 ||
        !Number.isSafeInteger(row.lifecycle_revision) ||
        row.lifecycle_revision < 1 ||
        (row.current !== null && !validRevision(row.current)) ||
        (sentences
          ? !Array.isArray(versions) ||
            !versions.every(validRevision) ||
            new Set(versions.map((item) => item.id)).size !== versions.length
          : versions !== undefined)
      );
    })
  )
    throw new ClientResponseError("词条状态响应不符合接口契约");
  return result.items;
}

type Endpoints = ReturnType<typeof createLexiconNextEndpoints>;

export function createLexiconWorkspace(
  http: HttpClient,
  original: Endpoints,
  session: () => number
) {
  // Reuse the installed client's exact editor headers and runtime decoder.
  // Only this manual editor omits the optional Agent probe.
  const manual = createLexiconNextEndpoints({
    ...http,
    get(path, options) {
      const headers = new Headers(options?.headers);
      headers.delete("x-tsz-next-generation");
      return http.get(path, { ...options, headers });
    }
  });
  // Keep capability negotiation and guarded writes on the same instance.
  // A slow or unavailable generation service must not block either operation.
  let active:
    { session: number; promise: Promise<NextCapabilities> } | undefined;
  function manualCapabilities() {
    const request = { session: session(), promise: manual.capabilities() };
    active = request;
    return request.promise.catch((error: unknown) => {
      if (active === request) active = undefined;
      throw error;
    });
  }
  async function negotiated() {
    const generation = session();
    await (active?.session === generation
      ? active.promise
      : manualCapabilities());
    if (generation !== session())
      throw new Error("登录状态已变化，请重新打开词条");
  }
  // Remember only a missing endpoint, never an entry or an authorization
  // failure. A rolling upgrade can make this route available again.
  let retryStatesAt = 0;
  return {
    ...original,
    publicationPreview: (
      ...args: Parameters<Endpoints["publicationPreview"]>
    ) => publicationPreviewWithReadiness(http, ...args),
    askFormCandidate: formAssistant(http),
    askExampleCandidate: exampleAssistant(http),
    capabilities: () => exampleCapabilities(http),
    manualCapabilities,
    async entryStates(ids: readonly string[], sentences?: boolean) {
      if (Date.now() < retryStatesAt) return undefined;
      const rows = await readEntryStates(http, ids, sentences);
      retryStatesAt = rows === undefined ? Date.now() + 60_000 : 0;
      return rows;
    },
    async create(...args: Parameters<Endpoints["create"]>) {
      await negotiated();
      return manual.create(...args);
    },
    async save(...args: Parameters<Endpoints["save"]>) {
      await negotiated();
      return manual.save(...args);
    }
  };
}
