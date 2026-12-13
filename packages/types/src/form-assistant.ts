import type {
  AssistantCandidateForm,
  NextAgentInput,
  NextAgentSource
} from "@nyaapet/tsz-frontend-core/types";

export type FormField = {
  dialect: "uk" | "us";
  field: "spelling" | "dict_phonetic";
};
export interface FormAssistantInput {
  generation: NextAgentInput;
  request_id: string;
  source_run_id: string;
  candidate_revision: number;
  target: { pos: string; form_type: string } & (
    FormField | { dialect?: never; field?: never }
  );
  current: AssistantCandidateForm;
  question: string;
  history: { role: "user" | "assistant"; content: string }[];
}
export interface FormAssistantResponse {
  request_id: string;
  candidate_revision: number;
  result_type:
    "answer" | "proposal" | "clarification" | "insufficient_evidence";
  answer: string;
  changes: (FormField & { before: string; after: string })[];
  sources: NextAgentSource[];
}
