import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { expect, it } from "vitest";
import { Image, Tabs } from "./disclosure";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";

it("键盘查看成组材料可切换大图和缩放，离开材料面板会移除预览", async () => {
  const view = render(
    <Image.PreviewGroup>
      <Image src="/certificate.jpg" alt="资格证书" />
      <Image src="/identity.jpg" alt="身份材料" />
    </Image.PreviewGroup>
  );
  fireEvent.keyDown(screen.getByRole("button", { name: "资格证书" }), {
    key: "Enter"
  });
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("img", { name: "资格证书" })).toHaveAttribute(
    "src",
    "/certificate.jpg"
  );
  fireEvent.keyDown(window, { key: "ArrowRight", keyCode: 39 });
  const second = await within(dialog).findByRole("img", { name: "身份材料" });
  expect(second).toHaveAttribute("src", "/identity.jpg");
  const before = second.style.transform;
  fireEvent.click(within(dialog).getByRole("button", { name: "放大" }));
  await waitFor(() => expect(second.style.transform).not.toBe(before));
  view.unmount();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("预览按钮随语言切换并保留缩放限制和操作", async () => {
  const content = (locale: "en-US" | "zh-Hant") => (
    <InterfaceI18nProvider locale={locale}>
      <Image src="/certificate.jpg" alt="资格证书" />
    </InterfaceI18nProvider>
  );
  const view = render(content("en-US"));
  fireEvent.keyDown(screen.getByRole("button", { name: "资格证书" }), {
    key: "Enter"
  });
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("button", { name: "Zoom out" })
  ).toBeDisabled();
  const image = within(dialog).getByRole("img", { name: "资格证书" });
  const before = image.style.transform;
  view.rerender(content("zh-Hant"));
  fireEvent.click(within(dialog).getByRole("button", { name: "放大" }));
  await waitFor(() => expect(image.style.transform).not.toBe(before));
  expect(
    within(dialog).getByRole("button", { name: "縮小" })
  ).not.toBeDisabled();
  expect(
    within(dialog).getByRole("button", { name: "水平翻轉" })
  ).toBeInTheDocument();
});

it("胶囊外观只作用于当前 Tabs，切换外观保留选中项和嵌套标签页", () => {
  const items = [
    { key: "first", label: "词形" },
    {
      key: "second",
      label: "词义",
      children: <Tabs items={[{ key: "nested", label: "例句" }]} />
    }
  ];
  const view = render(<Tabs items={items} />);
  fireEvent.click(screen.getByRole("tab", { name: "词义" }));
  view.rerender(<Tabs variant="pill" items={items} />);
  const selected = screen.getByRole("tab", { name: "词义", selected: true });
  expect(selected.closest(".ui-tabs")).toHaveClass("ui-tabs-pill");
  expect(
    screen.getByRole("tab", { name: "例句" }).closest(".ui-tabs")
  ).not.toHaveClass("ui-tabs-pill");
  fireEvent.click(screen.getByRole("tab", { name: "词形" }));
  expect(
    screen.getByRole("tab", { name: "词形", selected: true })
  ).toBeVisible();
});
