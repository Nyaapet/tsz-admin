import { useState, type ReactNode } from "react";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import { Button, Card } from "@tsz/ui/admin/display";
import { Modal, Tooltip } from "@tsz/ui/admin/overlays";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { V3ReferenceBadge } from "@/features/dictionary/word-creation-v3/components/V3ReferenceBadge";

export function MeaningDetail({
  id,
  index,
  summary,
  active,
  canDelete,
  deleteReason,
  onDelete,
  hasProperties,
  propertiesOpen,
  onToggleProperties,
  children
}: {
  id: string;
  index: number;
  summary: string;
  active: boolean;
  canDelete: boolean;
  deleteReason?: string;
  onDelete: () => void;
  hasProperties: boolean;
  propertiesOpen: boolean;
  onToggleProperties: () => void;
  children: ReactNode;
}) {
  const { t } = useLexiconEditorTranslation();
  const [deleting, setDeleting] = useState(false);
  // Keep opened editors mounted when moving between meanings (including in-progress inputs).
  const [visited, setVisited] = useState(active);
  if (!visited) {
    if (!active) return null;
    setVisited(true);
  }
  const label = t("review_meaning", { index: index + 1 });
  return (
    <section
      hidden={!active}
      inert={!active}
      aria-label={label}
      data-v3-field="meaning"
      data-v3-node-id={id}
      tabIndex={-1}
    >
      <Card
        className="meaning-detail"
        size="small"
        title={
          <div className="meaning-detail-title">
            <span>{label}</span>
            <h3 title={summary}>{summary}</h3>
            <V3ReferenceBadge label={t("meaning")} nodeIds={[id]} />
          </div>
        }
        extra={
          <>
            {hasProperties && (
              <Button
                type="text"
                size="small"
                icon={<SlidersHorizontal />}
                aria-expanded={propertiesOpen}
                onClick={onToggleProperties}
              >
                {t(
                  propertiesOpen
                    ? "meaning_hide_properties"
                    : "meaning_properties"
                )}
              </Button>
            )}
            <Tooltip
              title={
                !canDelete
                  ? (deleteReason ?? t("one_meaning_required"))
                  : undefined
              }
            >
              <Button
                type="text"
                size="small"
                icon={<Trash2 />}
                className="meaning-remove"
                disabled={!canDelete}
                aria-label={t("delete_meaning", { index: index + 1 })}
                onClick={() => setDeleting(true)}
              />
            </Tooltip>
          </>
        }
      >
        {children}
      </Card>
      <Modal
        title={t("delete_meaning_title")}
        open={deleting && active}
        maskClosable={false}
        okText={t("delete_confirm")}
        cancelText={t("cancel")}
        okButtonProps={{ danger: true, disabled: !canDelete }}
        cancelButtonProps={{ autoFocus: true }}
        onCancel={() => setDeleting(false)}
        onOk={() => {
          setDeleting(false);
          if (canDelete) onDelete();
        }}
      >
        {summary}
      </Modal>
    </section>
  );
}
