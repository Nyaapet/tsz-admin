import type {
  VoiceAssociation,
  VoiceEditorProps as SharedVoiceEditorProps
} from "@nyaapet/tsz-frontend-core/voice/types";
import type { TextLinkV3 } from "@tsz/types";

export * from "@nyaapet/tsz-frontend-core/voice/types";

export type VoiceEditorProps<TLink extends VoiceAssociation = TextLinkV3> =
  SharedVoiceEditorProps<TLink> & { requireLocalVoiceSelection?: boolean };
