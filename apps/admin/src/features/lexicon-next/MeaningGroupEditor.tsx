import { useReloadProtection } from "@tsz/shared/recovery";
import {
  useLayoutEffect,
  useState,
  type Dispatch,
  type SetStateAction
} from "react";
import type { NextDraft, NextMeaning, NextMeaningGroup } from "@tsz/types";
import { Input } from "@tsz/ui/admin/forms";
import { AdminControls } from "@tsz/ui/admin/context";
import { App, Modal } from "@tsz/ui/admin/overlays";
import { V3MeaningGroupsCard } from "@/features/dictionary/word-creation-v3/components/V3MeaningGroupsCard";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";

export function MeaningGroupEditor({
  groups,
  meanings,
  subtitlesAvailable,
  registerLeaveGuard,
  disabled,
  onChange,
  label,
  summary
}: {
  groups: NextMeaningGroup[];
  meanings: NextMeaning[];
  subtitlesAvailable: boolean;
  registerLeaveGuard?: (
    guard?: (discardConfirmed?: boolean) => Promise<boolean>
  ) => void;
  disabled: boolean;
  onChange: Dispatch<SetStateAction<NextDraft>>;
  label: (code: string) => string;
  summary: (meaning: NextMeaning) => string;
}) {
  const { t } = useLexiconEditorTranslation();
  const [draft, setDraft] = useState<NextMeaningGroup>();
  const index = groups.findIndex((g) => g.id === draft?.id);
  const { modal } = App.useApp();
  const original = groups[index];
  const dirty = !!(
    draft &&
    original &&
    (draft.name_zh !== original.name_zh ||
      draft.name_en !== original.name_en ||
      (draft.subtitle_zh ?? "") !== (original.subtitle_zh ?? "") ||
      (draft.subtitle_en ?? "") !== (original.subtitle_en ?? ""))
  );
  useReloadProtection("lexicon-meaning-group", dirty ? "dirty" : "clean");
  useLayoutEffect(() => {
    if (!registerLeaveGuard || !dirty) return;
    registerLeaveGuard(async (discardConfirmed) => {
      if (discardConfirmed) {
        setDraft(undefined);
        return true;
      }
      return new Promise<boolean>((resolve) =>
        modal.confirm({
          title: t("meaning_discard_group"),
          okText: t("next_editor_discard_edits"),
          cancelText: t("next_editor_continue"),
          autoFocusButton: "cancel",
          okButtonProps: { danger: true },
          onOk: () => {
            setDraft(undefined);
            resolve(true);
          },
          onCancel: () => resolve(false)
        })
      );
    });
    return () => registerLeaveGuard(undefined);
  }, [dirty, modal, registerLeaveGuard, t]);
  const counts = new Map<string, number>();
  const links = meanings.flatMap((m) => {
    const pos = m.part_of_speech ?? "";
    const number = (counts.get(pos) ?? 0) + 1;
    counts.set(pos, number);
    return draft && m.meaning_group_id === draft.id
      ? [{ meaning: m, pos, number }]
      : [];
  });
  function change(mutation: (rows: NextMeaningGroup[]) => void) {
    if (disabled) return;
    onChange((current) => {
      const rows = structuredClone(current.meaning_groups ?? groups);
      mutation(rows);
      return { ...current, meaning_groups: rows };
    });
  }
  return (
    <>
      <AdminControls componentDisabled={disabled}>
        <V3MeaningGroupsCard
          groups={groups}
          subtitlesAvailable={subtitlesAvailable}
          idFactory={() => crypto.randomUUID()}
          change={change}
          onEdit={(id) => setDraft(groups.find((g) => g.id === id))}
          onDelete={(id) => {
            if (disabled) return;
            onChange((current) => {
              const rows = current.meaning_groups ?? groups;
              if (rows.length <= 1) return current;
              return {
                ...current,
                meaning_groups: rows.filter((g) => g.id !== id),
                meanings: current.meanings.map((m) => {
                  if (m.meaning_group_id !== id) return m;
                  const next = { ...m };
                  delete next.meaning_group_id;
                  return next;
                })
              };
            });
          }}
        />
      </AdminControls>
      {draft && index >= 0 && (
        <Modal
          open
          title={t("meaning_edit_group")}
          maskClosable={false}
          keyboard={!dirty}
          width={620}
          okText={t("apply_to_draft")}
          cancelText={t("cancel")}
          okButtonProps={{
            disabled:
              disabled || (!draft.name_zh.trim() && !draft.name_en.trim())
          }}
          onCancel={() => setDraft(undefined)}
          onOk={() => {
            change((rows) => {
              const row = rows.find((g) => g.id === draft.id);
              if (!row) return;
              row.name_zh = draft.name_zh;
              row.name_en = draft.name_en;
              if (subtitlesAvailable)
                for (const key of ["subtitle_zh", "subtitle_en"] as const) {
                  if (draft[key]) row[key] = draft[key];
                  else delete row[key];
                }
            });
            setDraft(undefined);
          }}
        >
          <div className="meaning-group-editor">
            {(["zh", "en"] as const).map((locale) => {
              const name = `name_${locale}` as const;
              const subtitle = `subtitle_${locale}` as const;
              return (
                <div className="meaning-group-language" key={locale}>
                  <label>
                    {t(locale === "zh" ? "chinese" : "english")} ·{" "}
                    {t("group_name_label")}
                    <Input
                      disabled={disabled}
                      value={draft[name]}
                      onChange={(event) =>
                        setDraft({ ...draft, [name]: event.target.value })
                      }
                    />
                  </label>
                  {subtitlesAvailable && (
                    <label>
                      {t(locale === "zh" ? "chinese" : "english")} ·{" "}
                      {t("group_subtitle_label")}
                      <Input
                        disabled={disabled}
                        value={draft[subtitle] ?? ""}
                        onChange={(event) =>
                          setDraft({ ...draft, [subtitle]: event.target.value })
                        }
                      />
                    </label>
                  )}
                </div>
              );
            })}
            <div>
              <strong>
                {t("meaning_links")} · {links.length}
              </strong>
              <ul className="meaning-group-links">
                {links.map(({ meaning, pos, number }) => (
                  <li key={meaning.id}>
                    <span>
                      {label(pos)} · {number}
                    </span>
                    <span>{summary(meaning)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
