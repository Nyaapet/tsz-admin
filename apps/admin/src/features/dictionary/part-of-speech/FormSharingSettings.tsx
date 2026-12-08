import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { Alert, Button, Card, Empty } from "@tsz/ui/admin/display";
import { Form } from "@tsz/ui/admin/forms";
import { App, Popconfirm } from "@tsz/ui/admin/overlays";
import type {
  FormSharingGroup,
  FormSharingTemplate,
  PartOfSpeechCatalogResponse
} from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import { usePermission } from "@/lib/auth";
import { useContentTranslation } from "@/features/content/i18n";
import { newWordNodeId } from "../word-model/primitives";
import { partOfSpeechDataSource } from "../dataSource";
import { partOfSpeechKeys, usePartOfSpeechCatalog } from "./api";
import { localizedCatalogName } from "./catalog";
import { errorMessage } from "./PartOfSpeechSettings";
import { FormSharingMemberPicker } from "./FormSharingMemberPicker";
import "./form-sharing-settings.css";

const memberKey = (part: string, form: string) => `${part}:${form}`;
const formSharingKey = () => [...partOfSpeechKeys.all, "form-sharing"] as const;
const saveNoticeKey = "form-sharing-save";
// A save can finish after changing tabs and opening a new editor in the same App.
const latestSaveNotice = new WeakMap<
  ReturnType<typeof App.useApp>["message"],
  symbol
>();

export function FormSharingSettings({
  saveTarget
}: {
  saveTarget: HTMLElement | null;
}) {
  const { t } = useContentTranslation();
  const catalog = usePartOfSpeechCatalog();
  // Old backends can return 403 for unknown paths. The catalog advertises support first.
  const supported = catalog.data?.form_sharing !== undefined;
  const template = useQuery({
    queryKey: formSharingKey(),
    queryFn: () => partOfSpeechDataSource.getFormSharing(),
    enabled: supported
  });
  if (
    (catalog.isError && !catalog.data) ||
    (template.isError && !template.data)
  )
    return (
      <Alert
        type="error"
        showIcon
        title={t("sharing_load_failed")}
        action={
          <Button
            onClick={() => {
              void catalog.refetch();
              if (supported) void template.refetch();
            }}
          >
            {t("retry_spaced")}
          </Button>
        }
      />
    );
  if (catalog.isPending)
    return <Card className="form-sharing-settings" loading />;
  if (!supported) return <Alert type="info" title={t("sharing_unsupported")} />;
  if (!template.data) return <Card className="form-sharing-settings" loading />;
  return (
    <TemplateEditor
      catalog={catalog.data!}
      initial={template.data}
      saveTarget={saveTarget}
    />
  );
}

function TemplateEditor({
  catalog,
  initial,
  saveTarget
}: {
  catalog: PartOfSpeechCatalogResponse;
  initial: FormSharingTemplate;
  saveTarget: HTMLElement | null;
}) {
  const { t, i18n } = useContentTranslation();
  const { message, modal } = App.useApp();
  const client = useQueryClient();
  const canEdit = usePermission("lexicon_settings.edit_form_sharing");
  // Clean editors follow query data; editing pins the groups and their server revision.
  const [draft, setDraft] = useState<FormSharingTemplate>();
  const { revision, groups } = draft ?? initial;
  const setGroups = (groups: FormSharingGroup[]) =>
    setDraft({ revision, groups });
  const formId = useId();
  const [newGroupId, setNewGroupId] = useState<string>();
  const [error, setError] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const optionGroups = catalog.items
    .filter((part) => part.kind === "word")
    .map((part) => {
      const label = localizedCatalogName(part, i18n.language);
      return {
        key: part.id,
        label,
        options: (catalog.form_types ?? [])
          .filter(
            (form) => form.code === "base" || form.part_of_speech_id === part.id
          )
          .map((form) => {
            const formName = localizedCatalogName(form, i18n.language);
            return {
              value: memberKey(part.id, form.id),
              label: `${label} · ${formName}`,
              formName,
              member: { part_of_speech_id: part.id, form_type_id: form.id }
            };
          })
      };
    })
    .filter((part) => part.options.length > 0);
  const optionLabels = new Map(
    optionGroups.flatMap(({ options }) =>
      options.map(({ value, label }) => [value, label] as const)
    )
  );
  const used = new Map(
    groups.flatMap((group, index) =>
      group.members.map(
        (member) =>
          [
            memberKey(member.part_of_speech_id, member.form_type_id),
            index
          ] as const
      )
    )
  );
  const save = useMutation({
    mutationFn: () =>
      partOfSpeechDataSource.updateFormSharing({
        base_revision: revision,
        groups
      }),
    onMutate: () => {
      const attempt = Symbol();
      latestSaveNotice.set(message, attempt);
      message.open({
        key: saveNoticeKey,
        type: "loading",
        content: t("sharing_saving"),
        duration: 0
      });
      return attempt;
    },
    onSuccess: async (result, _, attempt) => {
      client.setQueryData(formSharingKey(), result);
      setDraft(undefined);
      setError(undefined);
      setConflict(false);
      await client.invalidateQueries({ queryKey: partOfSpeechKeys.all });
      if (attempt !== latestSaveNotice.get(message)) return;
      message.open({
        key: saveNoticeKey,
        type: "success",
        content: t("sharing_saved")
      });
    },
    onError: (cause, _, attempt) => {
      const stale =
        cause instanceof HttpError && cause.code === "revision_conflict";
      setConflict(stale);
      setError(stale ? t("sharing_conflict") : errorMessage(cause, t));
      if (attempt !== latestSaveNotice.get(message)) return;
      message.open({
        key: saveNoticeKey,
        type: stale ? "warning" : "error",
        content: t(stale ? "sharing_save_blocked" : "sharing_save_failed")
      });
    }
  });
  const reload = useMutation({
    mutationFn: async () => {
      await client.cancelQueries({ queryKey: formSharingKey() });
      return partOfSpeechDataSource.getFormSharing();
    },
    onSuccess: (result) => {
      client.setQueryData(formSharingKey(), result);
      setDraft(undefined);
      setError(undefined);
      setConflict(false);
    },
    onError: (cause) => setError(errorMessage(cause, t))
  });
  const pending = save.isPending || reload.isPending;
  return (
    <Card
      role="region"
      aria-labelledby={`${formId}-title`}
      className="form-sharing-settings"
      title={
        <h2 id={`${formId}-title`} className="form-sharing-settings__title">
          {t("sharing_title")}
        </h2>
      }
      extra={
        <span className="form-sharing-settings__count">
          {t("sharing_group_count", { count: groups.length })}
        </span>
      }
    >
      {saveTarget &&
        createPortal(
          <Button
            type="primary"
            htmlType="submit"
            form={formId}
            disabled={!canEdit || pending || conflict}
            loading={save.isPending}
          >
            {t("save_spaced")}
          </Button>,
          saveTarget
        )}
      <p className="form-sharing-settings__scope">{t("sharing_scope_help")}</p>
      <Form
        id={formId}
        onFinish={() => {
          if (!canEdit || pending || conflict) return;
          if (
            groups.some(
              (group) => group.members.length < 2 || group.members.length > 100
            )
          ) {
            setError(t("sharing_min_members"));
            latestSaveNotice.delete(message);
            message.open({
              key: saveNoticeKey,
              type: "warning",
              content: t("sharing_save_blocked")
            });
            return;
          }
          setError(undefined);
          setDraft({ revision, groups });
          save.mutate();
        }}
      >
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              conflict ? (
                <Button
                  disabled={pending}
                  onClick={() =>
                    modal.confirm({
                      title: t("sharing_reload_title"),
                      content: t("sharing_reload_help"),
                      onOk: () => reload.mutateAsync(),
                      okText: t("sharing_reload"),
                      cancelText: t("cancel_spaced")
                    })
                  }
                >
                  {t("sharing_reload")}
                </Button>
              ) : undefined
            }
          />
        )}
        {groups.length === 0 ? (
          <Empty description={t("sharing_empty")} />
        ) : (
          <ul className="form-sharing-settings__groups">
            {groups.map((group, index) => {
              const selectId = `${formId}-${group.id}`;
              const selected = group.members.map((member) => {
                const value = memberKey(
                  member.part_of_speech_id,
                  member.form_type_id
                );
                return {
                  value,
                  label: optionLabels.get(value) ?? value,
                  member
                };
              });
              const unavailable = selected.filter(
                ({ value }) => !optionLabels.has(value)
              );
              const choices = unavailable.length
                ? [
                    {
                      key: `${selectId}-unavailable`,
                      label: t("sharing_unavailable_labels"),
                      options: unavailable.map((option) => ({
                        ...option,
                        formName: option.label
                      }))
                    },
                    ...optionGroups
                  ]
                : optionGroups;
              return (
                <li key={group.id} className="form-sharing-settings__row">
                  <div className="form-sharing-settings__identity">
                    <label
                      htmlFor={selectId}
                      className="form-sharing-settings__label"
                    >
                      {t("sharing_group", { count: index + 1 })}
                    </label>
                    <span
                      id={`${selectId}-count`}
                      className="form-sharing-settings__count"
                    >
                      {t("sharing_member_count", {
                        count: group.members.length
                      })}
                    </span>
                  </div>
                  <FormSharingMemberPicker
                    id={selectId}
                    autoFocus={newGroupId === group.id}
                    selected={selected}
                    optionGroups={choices}
                    used={used}
                    groupIndex={index}
                    disabled={!canEdit || pending}
                    onToggle={(member, checked) =>
                      setGroups(
                        groups.map((row) =>
                          row.id === group.id
                            ? {
                                ...row,
                                members: checked
                                  ? [...row.members, member]
                                  : row.members.filter(
                                      (existing) =>
                                        existing.part_of_speech_id !==
                                          member.part_of_speech_id ||
                                        existing.form_type_id !==
                                          member.form_type_id
                                    )
                              }
                            : row
                        )
                      )
                    }
                  />
                  <Popconfirm
                    placement="bottomRight"
                    getPopupContainer={(trigger) =>
                      trigger.closest("li") ?? trigger.ownerDocument.body
                    }
                    title={t("sharing_delete_group_title", {
                      count: index + 1
                    })}
                    description={t("sharing_delete_group_help")}
                    okText={t("sharing_delete_group_confirm")}
                    okButtonProps={{ danger: true }}
                    cancelText={t("cancel_spaced")}
                    disabled={!canEdit || pending}
                    onConfirm={() =>
                      setGroups(groups.filter((row) => row.id !== group.id))
                    }
                  >
                    <Button
                      className="form-sharing-settings__delete"
                      type="text"
                      danger
                      aria-label={t("sharing_delete_group", {
                        count: index + 1
                      })}
                      disabled={!canEdit || pending}
                    >
                      {t("delete_spaced")}
                    </Button>
                  </Popconfirm>
                </li>
              );
            })}
          </ul>
        )}
        <Button
          className="form-sharing-settings__add"
          icon={<PlusIcon aria-hidden="true" />}
          disabled={!canEdit || pending || groups.length >= 100}
          onClick={() => {
            const id = newWordNodeId();
            setGroups([...groups, { id, members: [] }]);
            setNewGroupId(id);
          }}
        >
          {t("sharing_add_group")}
        </Button>
      </Form>
    </Card>
  );
}
