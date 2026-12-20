import { useUserTranslation } from "./i18n";
// 用户管理搜索行：单一关键词（昵称 / 手机号 / 邮箱）+ 注册时间 + 搜索 / 重置。
import { RotateCwIcon, SearchIcon } from "lucide-react";
import { Button, Card, Space } from "@tsz/ui/admin/display";
import { DatePicker, Form, Input, Select } from "@tsz/ui/admin/forms";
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
    <Card className="admin-filter-card" size="small">
      <Form
        className="admin-filter-form"
        colon={false}
        form={form}
        layout="inline"
        onFinish={onSearch}
      >
        <Form.Item name="q" label={t("keyword")}>
          <Input
            placeholder={t("keyword_placeholder")}
            allowClear
            style={{ width: 240 }}
          />
        </Form.Item>
        <Form.Item name="registeredDate" label={t("created")}>
          <DatePicker
            placeholder={t("date_placeholder")}
            style={{ width: 160 }}
          />
        </Form.Item>
        {showPresence && (
          <Form.Item name="isOnline" label={t("online_status")}>
            <Select
              allowClear
              placeholder={t("all")}
              style={{ width: 140 }}
              options={[
                { value: true, label: t("online") },
                { value: false, label: t("offline") }
              ]}
            />
          </Form.Item>
        )}
        <Form.Item className="admin-filter-actions">
          <Space>
            <Button type="primary" icon={<SearchIcon />} htmlType="submit">
              {t("search")}
            </Button>
            <Button
              icon={<RotateCwIcon />}
              onClick={() => {
                form.resetFields();
                onReset();
              }}
            >
              {t("reset")}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </Card>
  );
}
