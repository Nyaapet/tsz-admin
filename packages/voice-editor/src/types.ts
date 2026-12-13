import type {
  VoiceAssociation,
  VoiceEditorProps as SharedVoiceEditorProps
} from "@nyaapet/tsz-frontend-core/voice/types";
import type { TextLinkV3 } from "@tsz/types";

export * from "@nyaapet/tsz-frontend-core/voice/types";

export type VoiceEditorProps<TLink extends VoiceAssociation = TextLinkV3> =
  SharedVoiceEditorProps<TLink> & {
    /** 仅指定通用内容打开时的配音页签，不限制可用口音或写入范围。 */
    initialVoiceLocale?: "en-GB" | "en-US";
    requireLocalVoiceSelection?: boolean;
    /** 宿主提供文字保存动作，配音校验只在 captureResult(true) 时执行。 */
    allowTextOnlyCompletion?: boolean;
  };
