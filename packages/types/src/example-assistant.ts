import type {
  CEFRLevel,
  NextAgentInput
} from "@nyaapet/tsz-frontend-core/types";
import type {
  FormAssistantInput,
  FormAssistantResponse
} from "./form-assistant";

export interface NextExampleOptions {
  count: number;
  levels: CEFRLevel[];
  scene: string;
  requirements: string;
  translate: boolean;
}
export interface ExampleValue {
  text: string;
  level: string;
  translation: string;
}
export interface ExampleAssistantInput extends Omit<
  FormAssistantInput,
  "target" | "current"
> {
  generation: NextAgentInput & { example_options?: NextExampleOptions };
  target: { index: number };
  current: ExampleValue;
}
export interface ExampleAssistantResponse extends Omit<
  FormAssistantResponse,
  "changes"
> {
  changes: { field: keyof ExampleValue; before: string; after: string }[];
}
