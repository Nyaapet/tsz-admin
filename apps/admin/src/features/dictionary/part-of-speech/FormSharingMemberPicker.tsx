import { useRef, useState } from "react";
import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { Button, Empty, Tag } from "@nyaapet/ui/admin/display";
import { Checkbox, Input } from "@nyaapet/ui/admin/forms";
import { Popover } from "@nyaapet/ui/admin/overlays";
import type { FormSharingGroup } from "@tsz/types";
import { useContentTranslation } from "@/features/content/i18n";

type Member = FormSharingGroup["members"][number];
type OptionLabel = { value: string; label: string };
export type SharingOptionGroup = {
  key: string;
  label: string;
  options: (OptionLabel & { formName: string; member: Member })[];
};

export function FormSharingMemberPicker({
  id,
  selected,
  optionGroups,
  used,
  groupIndex,
  disabled,
  autoFocus,
  onToggle
}: {
  id: string;
  selected: OptionLabel[];
  optionGroups: SharingOptionGroup[];
  used: ReadonlyMap<string, number>;
  groupIndex: number;
  disabled: boolean;
  autoFocus: boolean;
  onToggle: (member: Member, checked: boolean) => void;
}) {
  const { t, i18n } = useContentTranslation();
  const [search, setSearch] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const query = search.trim().toLocaleLowerCase(i18n.language);
  const visibleGroups = optionGroups.flatMap((part) => {
    const options = part.options.filter((option) =>
      option.label.toLocaleLowerCase(i18n.language).includes(query)
    );
    return options.length ? [{ ...part, options }] : [];
  });
  const checked = new Set(selected.map((item) => item.value));
  const searchLabel = t("sharing_select_members");

  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      arrow={false}
      disabled={disabled}
      destroyOnHidden
      classNames={{ container: "form-sharing-picker__popup" }}
      onOpenChange={(open) => {
        if (open) return;
        if (panelRef.current?.contains(document.activeElement)) {
          triggerRef.current?.focus({ preventScroll: true });
        }
        setSearch("");
      }}
      content={
        <div ref={panelRef}>
          <div className="form-sharing-picker__search">
            <Input
              type="search"
              prefix={<SearchIcon aria-hidden="true" />}
              allowClear
              aria-label={searchLabel}
              placeholder={searchLabel}
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="form-sharing-picker__options">
            {visibleGroups.length === 0 && (
              <Empty description={t("sharing_no_matching_labels")} />
            )}
            {visibleGroups.map((part) => (
              <div key={part.key} role="group" aria-label={part.label}>
                <div className="form-sharing-picker__heading">{part.label}</div>
                {part.options.map((option) => {
                  const owner = used.get(option.value);
                  const reason =
                    owner !== undefined && owner !== groupIndex
                      ? t("sharing_member_in_use", { count: owner + 1 })
                      : undefined;
                  const reasonId = `${id}-${option.value}-owner`;
                  return (
                    <div
                      key={option.value}
                      className="form-sharing-picker__option"
                    >
                      <Checkbox
                        checked={checked.has(option.value)}
                        disabled={disabled || !!reason}
                        aria-describedby={reason ? reasonId : undefined}
                        onChange={(event) =>
                          onToggle(option.member, event.target.checked)
                        }
                      >
                        {option.formName}
                      </Checkbox>
                      {reason && (
                        <span
                          id={reasonId}
                          className="form-sharing-settings__count"
                        >
                          {reason}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      }
    >
      <Button
        ref={triggerRef}
        id={id}
        aria-describedby={`${id}-count`}
        autoFocus={autoFocus}
        disabled={disabled}
        className="form-sharing-settings__select"
        icon={<ChevronDownIcon aria-hidden="true" />}
        iconPlacement="end"
      >
        {selected.length ? (
          <span className="form-sharing-picker__tags">
            {selected.map(({ value, label }) => (
              <Tag key={value}>{label}</Tag>
            ))}
          </span>
        ) : (
          <span className="form-sharing-picker__placeholder">
            {t("sharing_choose_labels")}
          </span>
        )}
      </Button>
    </Popover>
  );
}
