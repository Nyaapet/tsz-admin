import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Table } from "./Table";

it("uses the shared rounded-row appearance by default", () => {
  const { container } = render(
    <Table
      columns={[{ key: "name", title: "名称", dataIndex: "name" }]}
      dataSource={[{ key: "1", name: "示例" }]}
      pagination={false}
    />
  );

  expect(container.querySelector(".ui-table-wrapper")).toHaveClass(
    "ui-table-rounded-rows"
  );
});
