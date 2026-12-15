import type { NextStudioChatInput, NextStudioReceipt } from "@tsz/types";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { gradedRequest, wordGuard } from "./graded";
import {
  history,
  requirements,
  memoryOverflow,
  studioContext,
  type Thread,
  type Turn
} from "./model";
import type { LocalImage } from "./images";

// Both the free preflight and the paid request must use this exact assembly.
// The entry editor adds the active section and dictionary sources to both.
export function requestInput(
  thread: Thread,
  question: string,
  mode: Turn["mode"],
  images: LocalImage[],
  prior?: Turn,
  separatePinned = true,
  selection: StudioSelection = defaultSelection
): NextStudioChatInput {
  const inputs =
    separatePinned || mode === "preview"
      ? studioContext(thread, mode === "preview")
      : { history: history(thread), requirements: requirements(thread) };
  const instructions = prior?.rules ?? thread.rules;
  const graded =
    mode === "preview" &&
    (prior
      ? !!prior.graded
      : (thread.graded ?? gradedRequest(instructions, question)));
  const guard = graded ? wordGuard(question) : undefined;
  const constraints = guard
    ? [guard, ...inputs.requirements]
    : inputs.requirements;
  if (memoryOverflow(constraints)) throw new RangeError("contextLimit");
  return {
    // Omit defaults to keep the original request compatible with older services.
    ...(selection.model !== defaultSelection.model
      ? { model: selection.model }
      : {}),
    ...(selection.reasoningEffort !== "none"
      ? { reasoning_effort: selection.reasoningEffort }
      : {}),
    context_report: true,
    request_id: newWordNodeId(),
    question,
    mode,
    history: inputs.history,
    instructions,
    ...(constraints.length ? { requirements: constraints } : {}),
    ...(prior?.answer ? { continuation: prior.answer } : {}),
    ...(graded ? { graded: true } : {}),
    ...(images.length
      ? { images: images.map(({ name, data_url }) => ({ name, data_url })) }
      : {}),
    references: thread.references
  };
}
export function reportMetrics(
  receipts: Pick<NextStudioReceipt, "cache_hit_tokens" | "cache_miss_tokens">[]
) {
  let hits = 0,
    misses = 0,
    known = 0;
  for (const row of receipts) {
    if (row.cache_hit_tokens === null || row.cache_miss_tokens === null)
      continue;
    hits += row.cache_hit_tokens;
    misses += row.cache_miss_tokens;
    known++;
  }
  return {
    hits,
    misses,
    known,
    rate: hits + misses ? hits / (hits + misses) : null
  };
}

const encoder = new TextEncoder();
export function inputBytes(body: NextStudioChatInput) {
  return encoder.encode(JSON.stringify(body)).length;
}

export type StudioSelection = {
  model: NonNullable<NextStudioChatInput["model"]>;
  reasoningEffort: NonNullable<NextStudioChatInput["reasoning_effort"]>;
};
export const defaultSelection: StudioSelection = {
  model: "deepseek-flash",
  reasoningEffort: "none"
};

export function usageStats({
  input_tokens: input,
  output_tokens: output,
  duration_ms: duration
}: Pick<NextStudioReceipt, "input_tokens" | "output_tokens" | "duration_ms">) {
  return {
    total: input == null || output == null ? null : input + output,
    speed: output == null || !duration ? null : (output * 1000) / duration
  };
}

// Only the Studio composer supports a suggested next action. This is a
// formatting request, never authorization. Match SUGGEST_REQUEST in tsz-agent.
export const skillSuggestionRequest =
  "本轮是工作台普通对话，可在回答后提出一个需编辑确认的技能建议。";
export function withSkillSuggestions(
  body: NextStudioChatInput
): NextStudioChatInput {
  if (body.mode !== "chat" || body.continuation || !body.question.trim())
    return body;
  const requirements = [skillSuggestionRequest, ...(body.requirements ?? [])];
  // Never crowd out an editor's pinned requirements to request suggestions.
  return memoryOverflow(requirements) ? body : { ...body, requirements };
}
