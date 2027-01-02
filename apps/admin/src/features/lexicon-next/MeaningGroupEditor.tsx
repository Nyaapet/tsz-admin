import { useReloadProtection } from "@tsz/shared/recovery";
import {
  useLayoutEffect,
  useState,
  useRef,
  type Dispatch,
  type SetStateAction
} from "react";
import type { NextDraft, NextMeaning, NextMeaningGroup } from "@tsz/types";
import { Input } from "@nyaapet/ui/admin/forms";
import { AdminControls } from "@nyaapet/ui/admin/context";
import { Button } from "@nyaapet/ui/admin/display";
import { App, Drawer } from "@nyaapet/ui/admin/overlays";
import { V3MeaningGroupsCard } from "@/features/dictionary/word-creation-v3/components/V3MeaningGroupsCard";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";

export function MeaningGroupEditor({
  groups,
  onClose,
  meanings,
  subtitlesAvailable,
  registerLeaveGuard,
  disabled,
  onChange,
  label,
  summary
}: {
  groups: NextMeaningGroup[];
  onClose: () => void;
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
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef({ length: groups.length, editing: draft?.id });
  useLayoutEffect(() => {
    const { length, editing } = previous.current;
    previous.current = { length: groups.length, editing: draft?.id };
    if (!list.current) return;
    if (editing) {
      const rows = list.current.querySelectorAll<HTMLElement>(
        ".word-meaning-group-item"
      );
      const origin = Array.from(rows).find(
        (row) => row.dataset.v3NodeId === editing
      );
      origin
        ?.querySelector<HTMLButtonElement>(".word-meaning-group-details")
        ?.focus();
    } else if (groups.length > length) {
      list.current
        .querySelector<HTMLInputElement>(
          '.word-meaning-group-item:last-child [data-v3-field="name_zh"]'
        )
        ?.focus();
    }
  }, [draft?.id, groups.length]);

  function apply() {
    if (!draft || disabled) return;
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
  }
  const editing = draft && original;
  return (
    <Drawer
      open
      rootClassName="meaning-drawer meaning-editor-drawer lexicon-next-meanings v3-meanings-v2"
      closable={!editing}
      mask={{ closable: !editing }}
      closeText={t("done")}
      title={t(editing ? "meaning_edit_group" : "meaning_groups")}
      titleNote={
        editing ? t("group_index", { index: index + 1 }) : t("meaning_shared")
      }
      size={640}
      onClose={() => {
        if (!editing) onClose();
        else if (!dirty) setDraft(undefined);
      }}
      extra={
        editing ? (
          <>
            <Button
              type="text"
              autoFocus={disabled}
              onClick={() => setDraft(undefined)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="primary"
              disabled={
                disabled || (!draft.name_zh.trim() && !draft.name_en.trim())
              }
              onClick={apply}
            >
              {t("meaning_apply_group")}
            </Button>
          </>
        ) : undefined
      }
    >
      {editing ? (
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
                    autoFocus={!disabled && locale === "zh"}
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
      ) : (
        <div ref={list}>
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
        </div>
      )}
    </Drawer>
  );
}
