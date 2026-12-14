import {
  ClientResponseError,
  createLexiconNextEndpoints
} from "@nyaapet/tsz-frontend-core/api-client";
import type {
  ExampleAssistantInput,
  ExampleAssistantResponse,
  NextCapabilities
} from "@tsz/types";
import type { HttpClient } from "./http";

// Negotiate only on the editor's AI probe. Keep the pinned core's strict decoder for the base fields.
export async function exampleCapabilities(
  http: HttpClient
): Promise<NextCapabilities & { example_review?: boolean }> {
  let enabled: boolean | undefined;
  const probe = createLexiconNextEndpoints({
    ...http,
    async get<T>(path: string, options?: Parameters<HttpClient["get"]>[1]) {
      const headers = new Headers(options?.headers);
      headers.set("x-tsz-next-example-review", "v1");
      const value = await http.get<T>(path, { ...options, headers });
      if (!value || typeof value !== "object" || !("example_review" in value))
        return value;
      const { example_review, ...rest } = value;
      if (typeof example_review !== "boolean")
        throw new ClientResponseError("例句助手能力响应无效");
      enabled = example_review;
      return rest as T;
    }
  });
  const base = await probe.capabilities();
  return enabled === undefined ? base : { ...base, example_review: enabled };
}

export type AskExampleCandidate = (
  id: string,
  input: ExampleAssistantInput,
  signal: AbortSignal
) => Promise<ExampleAssistantResponse>;

export function exampleAssistant(http: HttpClient): AskExampleCandidate {
  return async (id, input, signal) => {
    const result = await http.post<ExampleAssistantResponse>(
      `/lexicon-next/entries/${encodeURIComponent(id)}/generation/example-assistant`,
      input,
      { signal, headers: { "x-tsz-next-section-candidates": "v1" } }
    );
    if (
      !result ||
      result.request_id !== input.request_id ||
      result.candidate_revision !== input.candidate_revision ||
      ![
        "answer",
        "proposal",
        "clarification",
        "insufficient_evidence"
      ].includes(result.result_type) ||
      typeof result.answer !== "string" ||
      !result.answer.trim() ||
      Array.from(result.answer).length > 2000 ||
      !Array.isArray(result.sources) ||
      !result.sources.every(
        (s) =>
          s &&
          s.status === "found" &&
          typeof s.locator === "string" &&
          typeof s.source === "string" &&
          s.source.trim() &&
          typeof s.excerpt === "string" &&
          s.excerpt.trim()
      ) ||
      !Array.isArray(result.changes) ||
      (result.result_type === "proposal") !== !!result.changes.length ||
      result.changes.some(
        (c, i, all) =>
          !c ||
          !["text", "level", "translation"].includes(c.field) ||
          all.findIndex((v) => v.field === c.field) !== i ||
          c.before !== input.current[c.field] ||
          typeof c.after !== "string" ||
          !c.after ||
          c.after !== c.after.trim() ||
          c.after === c.before ||
          Array.from(c.after).length > 500 ||
          /\p{Cc}/u.test(c.after) ||
          (c.field === "level" && !/^[ABC][12]$/.test(c.after))
      )
    )
      throw new ClientResponseError(
        "例句助手返回的建议与本次提问不符，请重新核对。"
      );
    return result;
  };
}
