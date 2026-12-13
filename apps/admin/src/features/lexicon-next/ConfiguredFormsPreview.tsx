import { useFormGenerationTranslation } from "./formGenerationMessages";
import { expandFormContents } from "@tsz/shared";
import type { SharedFormsStepContentV3 } from "@tsz/types";
import { Card } from "@tsz/ui/admin/display";
import { V3FormContentOverview } from "@/features/dictionary/word-creation-v3/components/V3FormContentOverview";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useFormTypeLabel } from "@/features/dictionary/part-of-speech/FormTypeLabels";

export function ConfiguredFormsPreview({
  editor
}: {
  editor: SharedFormsStepContentV3;
}) {
  const { t } = useFormGenerationTranslation();
  const label = useFormTypeLabel();
  const posLabel = usePartOfSpeechLabel();
  const { pos } = expandFormContents(editor);
  return (
    <div className="lexicon-next-editor lexicon-next-forms lexicon-form-candidate-preview">
      {pos
        .filter((part) => part.forms.length)
        .map((part) => (
          <Card
            key={part.pos_id}
            size="small"
            title={
              <h2 className="v3-form-group-heading">
                {t("review_draft_forms")} · {posLabel(part.pos)}
              </h2>
            }
          >
            <V3FormContentOverview
              caption={t("review_draft_forms")}
              group={{ id: part.pos_id }}
              rows={part.forms.map((form) => ({
                membershipId: form.id,
                membershipCount: 1,
                formLabel: label(form.form_type),
                formTypeAriaLabel: label(form.form_type),
                formTypeDisabled: true,
                formTypeOptions: [],
                form
              }))}
            />
          </Card>
        ))}
    </div>
  );
}
