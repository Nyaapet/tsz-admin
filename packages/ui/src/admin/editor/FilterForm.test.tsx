import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Form, Input } from "../forms";
import { FilterForm, FilterActions } from "./index";
import { RetryAlert } from "../display";

it("筛选按钮提交当前字段，重置只调用外部处理且保留初始值", async () => {
  const finish = vi.fn();
  const reset = vi.fn();
  function Example() {
    const [form] = Form.useForm<{ q: string }>();
    return (
      <FilterForm
        form={form}
        initialValues={{ q: "默认" }}
        onFinish={finish}
        actions={
          <FilterActions
            submitLabel="查询"
            resetLabel="重置"
            onReset={() => {
              form.resetFields();
              reset();
            }}
          />
        }
      >
        <Form.Item name="q">
          <Input aria-label="关键词" />
        </Form.Item>
      </FilterForm>
    );
  }
  render(<Example />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "中心" } });
  fireEvent.click(screen.getByRole("button", { name: "查询" }));
  await waitFor(() => expect(finish).toHaveBeenCalledWith({ q: "中心" }));
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  expect(reset).toHaveBeenCalledOnce();
  expect(screen.getByRole("textbox")).toHaveValue("默认");
  expect(finish).toHaveBeenCalledOnce();
});
it("失败提示保留业务原因，重试一次只触发一次回调", () => {
  const retry = vi.fn();
  render(
    <RetryAlert
      title="加载失败"
      description="连接中断"
      retryLabel="重新读取"
      onRetry={retry}
    />
  );
  expect(screen.getByRole("alert")).toHaveTextContent("连接中断");
  fireEvent.click(screen.getByRole("button", { name: "重新读取" }));
  expect(retry).toHaveBeenCalledOnce();
});
