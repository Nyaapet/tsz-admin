import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  api: { admins: { create: vi.fn(), requestCreateCode: vi.fn() } }
}));

import { HttpError } from "@tsz/api-client";
import type { CreateAdminResponse } from "@tsz/types";
import { api } from "@/lib/auth";
import { CreateAdminModal } from "./CreateAdminModal";

// 表单校验/提交为异步，覆盖率插桩下全量并行运行偏慢，放宽超时抗竞争。
vi.setConfig({ testTimeout: 15000 });

const mockCreate = vi.mocked(api.admins.create);
const mockRequestCode = vi.mocked(api.admins.requestCreateCode);

// 后端 201：新账号 + 一次性临时密码（前端不再传密码/等级，等级恒为 admin）。
function createResponse(
  over?: Partial<CreateAdminResponse>
): CreateAdminResponse {
  return {
    admin: {
      id: "a1",
      phone: "13800138000",
      display_name: "小王",
      role: "admin",
      can_publish_lexicon: false,
      status: "active",
      created_at: "2026-07-06T00:00:00Z",
      updated_at: "2026-07-06T00:00:00Z",
      created_by: null
    },
    temporary_password: "Kd7mNpQ2rXt9",
    ...over
  };
}

function renderModal(
  onCreated = vi.fn(),
  onClose = vi.fn(),
  onPendingChange = vi.fn()
) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FeedbackApp>
        <CreateAdminModal
          open
          onClose={onClose}
          onPendingChange={onPendingChange}
          onCreated={onCreated}
        />
      </FeedbackApp>
    </QueryClientProvider>
  );
  return { onCreated, onClose, onPendingChange };
}

function fill(values: {
  phone?: string;
  display_name?: string;
  code?: string;
}) {
  if (values.phone !== undefined) {
    fireEvent.change(screen.getByPlaceholderText("用于登录的 11 位手机号"), {
      target: { value: values.phone }
    });
  }
  if (values.display_name !== undefined) {
    fireEvent.change(screen.getByPlaceholderText("管理员昵称"), {
      target: { value: values.display_name }
    });
  }
  if (values.code !== undefined) {
    fireEvent.change(
      screen.getByPlaceholderText("当前超管手机号收到的 6 位验证码"),
      {
        target: { value: values.code }
      }
    );
  }
}

const CREATE = /^创\s?建$/;

beforeEach(() => vi.clearAllMocks());

describe("CreateAdminModal", () => {
  it("空表单仅显示一条验证码提示，并把焦点送回首个无效输入框", async () => {
    renderModal();
    const create = screen.getByRole("button", { name: CREATE });
    create.focus();
    fireEvent.click(create);
    expect(await screen.findByText("请输入验证码")).toBeVisible();
    expect(screen.queryByText("请输入有效的验证码")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("手机号")).toHaveFocus());
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("不再收集密码/等级：无密码框与等级下拉", () => {
    renderModal();
    expect(
      screen.queryByPlaceholderText("至少 12 位，非纯数字")
    ).not.toBeInTheDocument();
    expect(screen.queryByText("权限等级")).not.toBeInTheDocument();
  });

  it("昵称含 < > 被拦截", async () => {
    renderModal();
    fill({ phone: "13800138000", display_name: "a<b", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    expect(
      await screen.findByText("昵称不能包含 < > 或控制字符")
    ).toBeInTheDocument();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("合法输入：提交 phone/display_name/code，成功把临时密码交父级", async () => {
    mockCreate.mockResolvedValue(createResponse());
    const { onCreated, onClose } = renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({
        phone: "13800138000",
        display_name: "小王",
        code: "123456"
      })
    );
    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        password: "Kd7mNpQ2rXt9",
        name: "小王"
      })
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("建号请求进行中禁止取消和重复提交", async () => {
    let resolveCreate!: (value: CreateAdminResponse) => void;
    mockCreate.mockReturnValue(
      new Promise<CreateAdminResponse>((resolve) => {
        resolveCreate = resolve;
      })
    );
    const { onClose, onPendingChange } = renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });

    const createButton = screen.getByRole("button", { name: CREATE });
    fireEvent.click(createButton);
    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(onPendingChange).toHaveBeenCalledWith(true);

    const cancelButton = screen.getByRole("button", { name: /取\s*消/ });
    expect(cancelButton).toBeDisabled();
    expect(createButton).toBeDisabled();
    fireEvent.click(cancelButton);
    fireEvent.click(createButton);
    expect(onClose).not.toHaveBeenCalled();
    expect(mockCreate).toHaveBeenCalledTimes(1);

    resolveCreate(createResponse());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(onPendingChange).toHaveBeenLastCalledWith(false);
  });

  it("点击获取验证码调用超管建号发码接口", async () => {
    mockRequestCode.mockResolvedValue(undefined);
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "获取验证码" }));
    await waitFor(() => expect(mockRequestCode).toHaveBeenCalledTimes(1));
    expect(
      await screen.findByText("验证码已发送至当前超级管理员手机号")
    ).toBeInTheDocument();
  });

  it("手机号重复 409：就地标红手机号字段", async () => {
    mockCreate.mockRejectedValue(
      new HttpError(409, "phone already registered")
    );
    renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    expect(await screen.findByText("该手机号已被占用")).toBeInTheDocument();
    expect(screen.getByLabelText("手机号")).toHaveFocus();
  });

  it("验证码错误 400：就地标红验证码字段", async () => {
    mockCreate.mockRejectedValue(new HttpError(400, "invalid code"));
    renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    expect(await screen.findByText("验证码无效或已过期")).toBeInTheDocument();
    expect(screen.getByLabelText("超管手机验证码")).toHaveFocus();
  });

  it("非 409 错误走通用错误提示", async () => {
    mockCreate.mockRejectedValue(new Error("server boom"));
    renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    expect(await screen.findByText("server boom")).toBeInTheDocument();
  });

  it("非 Error 拒绝：回退到通用文案「创建失败」", async () => {
    mockCreate.mockRejectedValue("boom");
    renderModal();
    fill({ phone: "13800138000", display_name: "小王", code: "123456" });
    fireEvent.click(screen.getByRole("button", { name: CREATE }));
    expect(await screen.findByText("创建失败")).toBeInTheDocument();
  });

  it("发码限流 429：提示稍后再试，不套用通用错误文案", async () => {
    mockRequestCode.mockRejectedValue(new HttpError(429, "too many requests"));
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "获取验证码" }));
    expect(
      await screen.findByText("请求过于频繁，请稍后再试")
    ).toBeInTheDocument();
    expect(screen.queryByText("too many requests")).not.toBeInTheDocument();
  });

  it("发码失败（其它 HttpError）：透传后端消息", async () => {
    mockRequestCode.mockRejectedValue(new HttpError(500, "短信通道故障"));
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "获取验证码" }));
    expect(await screen.findByText("短信通道故障")).toBeInTheDocument();
  });

  it("发码失败（非 Error）：回退到通用文案「验证码发送失败」", async () => {
    mockRequestCode.mockRejectedValue("boom");
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "获取验证码" }));
    expect(await screen.findByText("验证码发送失败")).toBeInTheDocument();
  });

  it("空闲时点取消：关闭弹窗且不建号", async () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: /取\s*消/ }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

it("语言切换保留校验、在途建号和字段冲突，不重发验证码或创建", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  let rejectCreation!: (error: unknown) => void;
  mockCreate.mockReset().mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectCreation = reject;
      })
  );
  mockRequestCode.mockReset().mockResolvedValue();
  const onCreated = vi.fn(),
    onClose = vi.fn(),
    onPendingChange = vi.fn();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <FeedbackApp>
          <CreateAdminModal
            open
            onClose={onClose}
            onCreated={onCreated}
            onPendingChange={onPendingChange}
          />
        </FeedbackApp>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fill({ phone: "19900000019", display_name: "<name>", code: "000019" });
  fireEvent.click(screen.getByRole("button", { name: CREATE }));
  await screen.findByText("昵称不能包含 < > 或控制字符");
  view.rerender(content("en-GB"));
  await screen.findByText(
    "Display names cannot contain < > or control characters"
  );
  const name = screen.getByPlaceholderText("Administrator display name");
  fireEvent.change(name, { target: { value: "保留 Name" } });
  fireEvent.click(screen.getByRole("button", { name: "Get code" }));
  await waitFor(() => expect(mockRequestCode).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: "Create" }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  for (const locale of ["zh-Hant", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(name).toHaveValue("保留 Name");
    expect(mockRequestCode).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  }
  await act(async () => rejectCreation(new HttpError(409, "occupied")));
  await screen.findByText("该手机号已被占用");
  view.rerender(content("en-US"));
  await screen.findByText("This phone number is already in use");
  expect(mockCreate).toHaveBeenCalledWith({
    phone: "19900000019",
    display_name: "保留 Name",
    code: "000019"
  });
  expect(onCreated).not.toHaveBeenCalled();
});

it("uses the stable OTP code when the server detail is localized", async () => {
  mockCreate.mockRejectedValue(
    new HttpError(400, "驗證資料已失效", [], "invalid_otp_code")
  );
  renderModal();
  fill({ phone: "13900001555", display_name: "测试", code: "123456" });
  fireEvent.click(screen.getByRole("button", { name: CREATE }));
  expect(await screen.findByText("验证码无效或已过期")).toBeInTheDocument();
});
