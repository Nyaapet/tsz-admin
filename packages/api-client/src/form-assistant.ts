import { ClientResponseError } from "@nyaapet/tsz-frontend-core/api-client";
import type { FormAssistantInput, FormAssistantResponse } from "@tsz/types";
import type { HttpClient } from "./http";

export type AskFormCandidate = (
  id: string,
  input: FormAssistantInput,
  signal: AbortSignal
) => Promise<FormAssistantResponse>;

export function formAssistant(http: HttpClient): AskFormCandidate {
  return async (id, input, signal) => {
    const result = await http.post<FormAssistantResponse>(
      `/lexicon-next/entries/${encodeURIComponent(id)}/generation/assistant`,
      input,
      { signal, headers: { "x-tsz-next-section-candidates": "v1" } }
    );
    const seen = new Set<string>();
    const target = input.target;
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
          [s.source, s.status, s.excerpt, s.locator].every(
            (v) => typeof v === "string"
          ) &&
          s.status === "found" &&
          !!s.source.trim() &&
          !!s.excerpt.trim()
      ) ||
      !Array.isArray(result.changes) ||
      (result.result_type === "proposal") !== !!result.changes.length ||
      result.changes.some((c) => {
        if (
          !c ||
          !["uk", "us"].includes(c.dialect) ||
          !["spelling", "dict_phonetic"].includes(c.field)
        )
          return true;
        const key = c.dialect + ":" + c.field;
        if (seen.has(key)) return true;
        seen.add(key);
        return (
          (target.dialect &&
            (c.dialect !== target.dialect || c.field !== target.field)) ||
          c.before !== input.current[c.dialect][c.field] ||
          typeof c.after !== "string" ||
          !c.after.trim() ||
          c.after.trim() !== c.after ||
          c.after === c.before ||
          c.after.length > (c.field === "spelling" ? 100 : 200)
        );
      })
    )
      throw new ClientResponseError(
        "词形助手返回的建议与本次提问不符，请重新核对。"
      );
    return result;
  };
}
