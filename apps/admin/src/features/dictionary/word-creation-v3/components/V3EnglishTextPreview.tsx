import { useLexiconEditorTranslation } from "../../i18n/editor";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import type { EnglishTextV3 } from "@tsz/types";
import { Flex, Tag, Typography } from "@nyaapet/ui/admin/display";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { dialectLabel } from "../presentation";
import "@tsz/voice-editor/styles.css";
import "./V3EnglishTextPreview.css";
import { PronunciationPreviewControls } from "../../word-creation/PronunciationPreview";

export function V3EnglishTextPreview({
  value,
  hideCommonDialect = false,
  showPlayback = false,
  textRole = "example"
}: {
  value: EnglishTextV3;
  hideCommonDialect?: boolean;
  showPlayback?: boolean;
  textRole?: "definition" | "example";
}) {
  const { t } = useLexiconEditorTranslation();
  const rows =
    value.mode === "unified"
      ? [{ dialect: "common" as const, variant: value.common }]
      : (["uk", "us"] as const).flatMap((dialect) => {
          const slot = value[dialect];
          return slot.state === "ready"
            ? [{ dialect, variant: slot.variant }]
            : [];
        });
  return (
    <Flex vertical gap={4}>
      {rows.map(({ dialect, variant }) => (
        <div key={variant.id}>
          <Flex align="stretch">
            {showPlayback && (
              <div className="v3-english-preview-playback">
                <PronunciationPreviewControls
                  pronunciationId={variant.id}
                  content={toRichTextV2(variant.value)}
                  voiceProfile={variant.voice_profile ?? undefined}
                  audioAssets={variant.audio_assets}
                  dialect={dialect}
                  ariaLabelPrefix={t("panel_whole_sentence")}
                  playbackOnly
                  assetOnly
                />
              </div>
            )}
            <div
              className={showPlayback ? "v3-english-preview-text" : undefined}
            >
              {(!hideCommonDialect || dialect !== "common") && (
                <Tag>{dialectLabel(dialect, t)}</Tag>
              )}
              <RichTextReadOnly
                className="tsz-entry-en"
                textRole={textRole}
                value={variant.value}
              />
            </div>
          </Flex>
          {variant.text_links?.map((link) => (
            <Typography.Text
              key={link.id}
              className="tsz-entry-en"
              type="secondary"
              style={{ display: "block" }}
            >
              {link.source_segments
                .map((segment) => segment.surface)
                .join(" … ")}{" "}
              →{" "}
              <span className="tsz-words">
                {link.target_headword ?? t("panel_linked_entries")}
              </span>{" "}
              · {link.target_gloss ?? t("panel_meanings_2")}
            </Typography.Text>
          ))}
        </div>
      ))}
    </Flex>
  );
}
