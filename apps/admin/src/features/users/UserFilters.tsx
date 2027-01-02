import { FilterActions, FilterForm } from "@nyaapet/ui/admin/editor";
import { useUserTranslation } from "./i18n";
import { DatePicker, Form, Input, Select } from "@nyaapet/ui/admin/forms";
import type { UserFilterValues } from "./listQuery";

interface Props {
  showPresence: boolean;
  onSearch: (values: UserFilterValues) => void;
  onReset: () => void;
}

export function UserFilters({ onSearch, onReset, showPresence }: Props) {
  const { t } = useUserTranslation();
  const [form] = Form.useForm<UserFilterValues>();

  return (
    <FilterForm
      form={form}
      onFinish={onSearch}
      actions={
        <FilterActions
          submitLabel={t("search")}
          resetLabel={t("reset")}
          onReset={() => {
            form.resetFields();
            onReset();
          }}
        />
      }
    >
      <Form.Item name="q" label={t("keyword")}>
        <Input placeholder={t("keyword_placeholder")} allowClear />
      </Form.Item>
      <Form.Item name="registeredDate" label={t("created")}>
        <DatePicker placeholder={t("date_placeholder")} />
      </Form.Item>
      {showPresence && (
        <Form.Item name="isOnline" label={t("online_status")}>
          <Select
            allowClear
            placeholder={t("all")}
            options={[
              { value: true, label: t("online") },
              { value: false, label: t("offline") }
            ]}
          />
        </Form.Item>
      )}
    </FilterForm>
  );
}
