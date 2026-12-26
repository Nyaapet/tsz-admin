import { RotateCwIcon, SearchIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button, Card } from "../display";
import { Form, type FormProps } from "../forms/Form";
import { SearchFilters } from "./SearchFilters";
import "./filters.css";

type FilterFormProps<Values> = Omit<
  FormProps<Values>,
  "layout" | "colon" | "children"
> & {
  children: ReactNode;
  actions?: ReactNode;
};

/** 常显筛选区。页面决定提交方式、查询参数及刷新时机。 */
export function FilterForm<Values>({
  children,
  actions,
  ...form
}: FilterFormProps<Values>) {
  return (
    <Card className="admin-filter-card" size="small">
      <Form<Values> {...form} colon={false} layout="vertical">
        <SearchFilters layout="wrap" actions={actions}>
          {children}
        </SearchFilters>
      </Form>
    </Card>
  );
}

/** 仅用于表单的标准提交/重置组合。重置逻辑由页面提供，避免重复发起请求。 */
export function FilterActions({
  submitLabel,
  resetLabel,
  onReset
}: {
  submitLabel: ReactNode;
  resetLabel: ReactNode;
  onReset: () => void;
}) {
  return (
    <>
      <Button type="primary" icon={<SearchIcon />} htmlType="submit">
        {submitLabel}
      </Button>
      <Button icon={<RotateCwIcon />} onClick={onReset}>
        {resetLabel}
      </Button>
    </>
  );
}
