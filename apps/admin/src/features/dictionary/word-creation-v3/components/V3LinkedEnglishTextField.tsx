import { useLexiconEditorTranslation } from "../../i18n/editor";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import { PronunciationPreviewControls } from "../../word-creation/PronunciationPreview";
import type {
  Dialect,
  EnglishTextV3,
  RichTextVariantV3,
  DraftFormsStepContentV3,
  DraftMeaningsStepContentWritableV3
} from "@tsz/types";
import { Flex } from "@nyaapet/ui/admin/display";
import type { ReactNode } from "react";
import { editableEnglishText } from "../meaningsModel";
import { dialectLabel } from "../presentation";
import { V3VoiceTextField } from "./V3VoiceTextField";
import { V3TextAssociationPicker } from "./V3TextAssociationPicker";
import { V3GrammarFormPicker } from "./V3GrammarFormPicker";
import { useReadingPreviewAdapter } from "./useReadingPreviewAdapter";

function variantAt(
  content: EnglishTextV3,
  dialect: Dialect
): RichTextVariantV3 {
  if (content.mode === "unified") return content.common;
  const slot = dialect === "us" ? content.us : content.uk;
  if (slot.state !== "ready")
    throw new Error("The selected text variant is missing");
  return slot.variant;
}

export function V3LinkedEnglishTextField({
  value,
  label,
  suffix,
  renderEditorTitle,
  placeholder,
  wordId,
  forms,
  meanings,
  readOnly,
  linksEnabled,
  onChange
}: {
  value: EnglishTextV3;
  label: string;
  suffix: string;
  renderEditorTitle?: (dialect: Dialect) => ReactNode;
  placeholder?: string;
  wordId?: string;
  forms?: DraftFormsStepContentV3;
  meanings?: DraftMeaningsStepContentWritableV3;
  readOnly?: boolean;
  linksEnabled: boolean;
  onChange: (next: EnglishTextV3) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const createReadingPreviewAdapter = useReadingPreviewAdapter(wordId, forms);
  const update = (dialect: Dialect, patch: Partial<RichTextVariantV3>) => {
    if (readOnly) return;
    const next = structuredClone(value);
    Object.assign(variantAt(next, dialect), patch);
    onChange(next);
  };
  return (
    <Flex vertical gap={6} style={{ width: "100%" }}>
      {editableEnglishText(value).map((row) => {
        const variant = variantAt(value, row.dialect);
        return (
          <V3VoiceTextField
            key={row.variant_id}
            value={variant.value}
            placeholder={placeholder}
            mode="association"
            audioUploadEnabled
            recommendationArea="meaning"
            dialect={row.dialect}
            leadingAction={
              <PronunciationPreviewControls
                recommendationArea="meaning"
                playbackOnly
                assetOnly={readOnly}
                pronunciationId={row.variant_id}
                dialect={row.dialect}
                ariaLabelPrefix={`${label} ${dialectLabel(row.dialect, t)}${suffix}`}
                content={toRichTextV2(variant.value)}
                voiceProfile={variant.voice_profile ?? undefined}
                audioAssets={variant.audio_assets}
                previewAdapter={createReadingPreviewAdapter(
                  variant.reading_links ?? []
                )}
              />
            }
            textLinks={variant.text_links}
            readingLinks={variant.reading_links}
            createReadingPreviewAdapter={createReadingPreviewAdapter}
            renderReadingPicker={(props) => (
              <V3GrammarFormPicker
                {...props}
                wordId={wordId}
                forms={forms}
                meanings={meanings}
              />
            )}
            ariaLabel={`${label} ${dialectLabel(row.dialect, t)}${suffix}`}
            editorTitle={renderEditorTitle?.(row.dialect)}
            nodeId={row.variant_id}
            field="value"
            readOnly={readOnly}
            onCommit={(result) =>
              update(row.dialect, {
                ...(!readOnly
                  ? {
                      value: result.value,
                      reading_links: result.readingLinks,
                      voice_profile: result.voiceProfile,
                      audio_assets: result.audioAssets
                    }
                  : {}),
                ...(linksEnabled || variant.text_links
                  ? { text_links: result.textLinks }
                  : {})
              })
            }
            voiceProfile={variant.voice_profile}
            onVoiceProfileChange={(voice_profile) =>
              update(row.dialect, { voice_profile })
            }
            audioAssets={variant.audio_assets}
            onAudioAssetsChange={(audio_assets) =>
              update(row.dialect, { audio_assets })
            }
            renderAssociationPicker={
              linksEnabled
                ? (props) => (
                    <V3TextAssociationPicker
                      {...props}
                      wordId={wordId}
                      forms={forms}
                      meanings={meanings}
                      dialect={row.dialect}
                    />
                  )
                : undefined
            }
            onAssociationsChange={(text_links) =>
              update(row.dialect, { text_links })
            }
            onChange={(text, text_links, reading_links) =>
              update(row.dialect, {
                value: text,
                reading_links,
                ...(linksEnabled || variant.text_links ? { text_links } : {})
              })
            }
          />
        );
      })}
    </Flex>
  );
}
