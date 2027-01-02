import { renderListStyles } from "@/list-layout.test-helper";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "@nyaapet/ui/admin/overlays";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { TeacherApplicationsPage } from "./TeacherApplications";
import { api, usePermission } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  usePermission: vi.fn(),
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ profile: { id: "admin-1" } }),
  api: {
    teacherCertification: {
      list: vi.fn(),
      detail: vi.fn(),
      review: vi.fn(),
      file: vi.fn(),
      revoke: vi.fn()
    }
  }
}));

const application = {
  id: "application-1",
  user_id: "user-1",
  real_name: "李老师",
  contact: "teacher@example.test",
  statement: "申请任教",
  status: "pending" as const,
  submitted_at: "2026-09-28T00:00:00Z",
  reviewed_at: null,
  review_reason: null,
  revoked_at: null,
  revoke_reason: null,
  material_status: "complete" as const,
  material_uploaded_count: 4,
  material_required_count: 4
};

function renderPage(element: React.ReactNode, path = "/teacher-applications") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <InterfaceI18nProvider locale="zh-Hans">
      <QueryClientProvider client={client}>
        <App>
          <MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(usePermission).mockReturnValue(true);
  vi.mocked(api.teacherCertification.list).mockResolvedValue({
    items: [application],
    total: 1
  });
  vi.mocked(api.teacherCertification.detail).mockResolvedValue({
    application,
    files: []
  });
});

it("切换自管理员管理时，教师申请列表仍跟随外层宽度，筛选表单保持可换行", async () => {
  renderListStyles(
    "features/teacher-certification/teacher-certification.css",
    "features/admins/admin-management.css"
  );
  renderPage(<TeacherApplicationsPage />);
  const form = (
    await screen.findByRole("textbox", { name: "搜索姓名或联系方式" })
  ).closest("form")!;
  const page = screen
    .getByRole("heading", { level: 1 })
    .closest(".ui-page-header")!.parentElement!;
  expect(getComputedStyle(form).display).toBe("flex");
  expect(getComputedStyle(form).flexWrap).toBe("wrap");
  expect(getComputedStyle(page).gap).toBe("var(--ui-space-6)");
  expect(getComputedStyle(page).width).not.toContain("1320px");
});

it("renders the application list and links each row to independent detail", async () => {
  renderPage(<TeacherApplicationsPage />);
  expect(await screen.findByText("李老师")).toBeInTheDocument();
  const action = screen.getByRole("button", { name: "查看详情" });
  expect(action).toBeInTheDocument();
  fireEvent.click(action);
  expect(
    await screen.findByRole("dialog", { name: "申请详情" })
  ).toBeInTheDocument();
});

it("submits server search from the list page", async () => {
  vi.mocked(api.teacherCertification.list)
    .mockResolvedValueOnce({ items: [application], total: 1 })
    .mockResolvedValueOnce({ items: [], total: 0 });
  renderPage(<TeacherApplicationsPage />);
  await screen.findByText("李老师");
  fireEvent.change(
    screen.getByRole("textbox", { name: "搜索姓名或联系方式" }),
    {
      target: { value: "teacher@example.test" }
    }
  );
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await waitFor(() =>
    expect(api.teacherCertification.list).toHaveBeenLastCalledWith(
      1,
      20,
      "pending",
      "teacher@example.test"
    )
  );
  expect(await screen.findByText("没有匹配的申请")).toBeInTheDocument();
});

it("keeps status-specific empty copy on the list page", async () => {
  vi.mocked(api.teacherCertification.list).mockResolvedValue({
    items: [],
    total: 0
  });
  renderPage(<TeacherApplicationsPage />);
  fireEvent.click(screen.getByRole("radio", { name: "已驳回" }));
  expect(await screen.findByText("当前状态没有教师申请")).toBeInTheDocument();
});

it("opens an independent review drawer from the application list", async () => {
  renderPage(<TeacherApplicationsPage />);
  await screen.findByText("李老师");
  fireEvent.click(screen.getByRole("button", { name: "查看详情" }));
  expect(
    await screen.findByRole("dialog", { name: "申请详情" })
  ).toBeInTheDocument();
  expect(await screen.findByText("申请任教")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "通过" })).toBeInTheDocument();
});

it("requires a rejection reason in the review drawer", async () => {
  renderPage(<TeacherApplicationsPage />);
  await screen.findByText("李老师");
  fireEvent.click(screen.getByRole("button", { name: "查看详情" }));
  await screen.findByText("申请任教");
  fireEvent.click(screen.getByRole("button", { name: "驳回" }));
  fireEvent.click(screen.getByRole("button", { name: "确认驳回" }));
  expect(await screen.findByText("请填写驳回原因")).toBeInTheDocument();
  expect(api.teacherCertification.review).not.toHaveBeenCalled();
});

it("keeps sensitive materials out of the detail page without permission", async () => {
  vi.mocked(usePermission).mockImplementation(
    (permission) =>
      permission === "teacherapply.access" ||
      permission === "teacherapply.review"
  );
  vi.mocked(api.teacherCertification.detail).mockResolvedValue({
    application,
    files: [
      {
        id: "private-file",
        kind: "id_front",
        content_type: "image/png",
        size_bytes: 100
      }
    ]
  });
  renderPage(<TeacherApplicationsPage />);
  await screen.findByText("李老师");
  fireEvent.click(screen.getByRole("button", { name: "查看详情" }));
  expect(
    await screen.findByText("未开通资格证书或身份证查看权限")
  ).toBeInTheDocument();
  expect(api.teacherCertification.file).not.toHaveBeenCalled();
});
