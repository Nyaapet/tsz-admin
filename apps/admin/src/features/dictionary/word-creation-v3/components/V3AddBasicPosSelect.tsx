import { useRef } from "react";
import { localizedCatalogName } from "../../part-of-speech/catalog";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { ChevronDownIcon, CirclePlusIcon, PlusIcon } from "lucide-react";
import { Alert, Button, EmptyState, Skeleton } from "@nyaapet/ui/admin/display";
import { Select } from "@nyaapet/ui/admin/forms";
import { Dropdown } from "@nyaapet/ui/admin/overlays";
import { useAdminDisabled } from "@nyaapet/ui/admin/context";
import type {
  DraftFormsStepContentV3,
  PartOfSpeechCatalogItem,
  PartOfSpeechCatalogResponse,
  WordEntryKindV3
} from "@tsz/types";

export interface V3AddBasicPosSelectProps {
  compact?: boolean;
  labeled?: boolean;
  firstPosStep?: "forms" | "meanings";
  catalog?: PartOfSpeechCatalogResponse;
  /** 词条自身是单词还是短语；给定时候选只列同一侧的词性。 */
  entryKind?: WordEntryKindV3;
  forms: DraftFormsStepContentV3;
  isError?: boolean;
  isPending?: boolean;
  onRetry?: () => void;
  onAdd: (item: PartOfSpeechCatalogItem) => void;
}

export function V3AddBasicPosSelect({
  compact = false,
  labeled = false,
  firstPosStep,
  catalog,
  entryKind,
  forms,
  isError = false,
  isPending = false,
  onRetry,
  onAdd
}: V3AddBasicPosSelectProps) {
  const { t, i18n } = useLexiconEditorTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const adminDisabled = useAdminDisabled();
  const disabled = adminDisabled || isError || isPending;
  const usedPosCodes = new Set(forms.pos.map((pos) => pos.pos));
  // 挂错一侧后端会以 part_of_speech_kind_mismatch 拒绝，不放进候选。
  const availableItems = (catalog?.items ?? []).filter(
    (item) =>
      !usedPosCodes.has(item.code) && (!entryKind || item.kind === entryKind)
  );

  if (firstPosStep) {
    // 目录失败由步骤内的可重试提示处理，避免同时显示空状态。
    if (isError) return null;
    if (isPending) return <Skeleton active paragraph={{ rows: 2 }} />;
    if (adminDisabled) return <EmptyState description={t("no_pos")} />;
    if (!availableItems.length)
      return (
        <Alert
          type="info"
          title={t("no_matching_pos")}
          action={
            onRetry && (
              <Button size="small" onClick={onRetry}>
                {t("retry")}
              </Button>
            )
          }
        />
      );
    const label = t("add_pos_button");
    return (
      <EmptyState
        className="word-forms-empty-pos-toolbar"
        description={
          <>
            <h3>{t("first_pos_title")}</h3>
            {!labeled &&
              t(
                firstPosStep === "forms"
                  ? "first_pos_forms"
                  : "first_pos_meanings"
              )}
          </>
        }
      >
        <Dropdown
          classNames={{ root: "word-add-basic-pos-dropdown" }}
          placement="bottom"
          trigger={["click"]}
          menu={{
            "aria-label": label,
            items: availableItems.map((item) => ({
              key: item.code,
              label: localizedCatalogName(item, i18n.language),
              onClick: () => {
                // 首次添加会卸载菜单和按钮，焦点跟随当前步骤的新标签。
                const step = trigger.current?.closest(
                  ".v3-forms-step, .lexicon-next-meanings"
                );
                onAdd(item);
                requestAnimationFrame(() => {
                  if (
                    document.activeElement === document.body &&
                    !step?.closest("[inert]")
                  ) {
                    step
                      ?.querySelector<HTMLElement>(
                        '.word-pos-tabs [role="tab"][aria-selected="true"]'
                      )
                      ?.focus();
                  }
                });
              }
            }))
          }}
        >
          <Button
            ref={trigger}
            className="word-add-basic-pos-button"
            type="primary"
            icon={<PlusIcon />}
          >
            {label}
            <ChevronDownIcon aria-hidden="true" />
          </Button>
        </Dropdown>
      </EmptyState>
    );
  }

  return (
    <Select
      aria-label={t("add_pos")}
      className="word-add-basic-pos-select"
      disabled={disabled}
      loading={isPending}
      onChange={(code) => {
        const item = availableItems.find(
          (candidate) => candidate.code === code
        );
        if (item) onAdd(item);
      }}
      options={availableItems.map((item) => ({
        value: item.code,
        label: localizedCatalogName(item, i18n.language)
      }))}
      placeholder={t("add_pos")}
      style={{ width: compact ? (labeled ? 112 : 24) : 190 }}
      popupMatchSelectWidth={190}
      styles={
        compact
          ? {
              root: { padding: 0 },
              content: { marginInlineEnd: 0, width: "100%", height: "100%" },
              input: { width: "100%", height: "100%" },
              placeholder: { display: "none" },
              suffix: {
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 14,
                color:
                  isError || isPending ? undefined : "var(--ui-color-primary)",
                pointerEvents: "none"
              }
            }
          : undefined
      }
      variant={compact ? "borderless" : undefined}
      suffixIcon={
        compact ? (
          labeled ? (
            <span className="forms-add-pos">
              <PlusIcon size={15} />
              {t("add_pos_button")}
            </span>
          ) : (
            <CirclePlusIcon />
          )
        ) : (
          <PlusIcon />
        )
      }
      value={null}
    />
  );
}
