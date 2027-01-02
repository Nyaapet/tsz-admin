import "./examples.css";
import { useState } from "react";
import {
  EditorContainer,
  EditorGroup,
  SortableTableRow,
  useSortableRows
} from "@nyaapet/ui/admin/editor";
import { Button } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { Plus, Trash2 } from "lucide-react";
export default function Groups() {
  const [closed, collapse] = useState(false);
  const [items, setItems] = useState([
    { id: "1", label: "原形", value: "write" },
    { id: "2", label: "过去式", value: "wrote" },
    { id: "3", label: "过去分词", value: "written" }
  ]);
  const sorting = useSortableRows({
    getKey: (row) => row.id,
    items,
    onChange: setItems,
    scopeId: "forms",
    dragType: "application/x-example-row"
  });
  return (
    <EditorContainer className="catalog-example">
      <EditorGroup
        title="词形组 1"
        count={items.length + " 个词形"}
        collapsed={closed}
        onToggle={() => collapse(!closed)}
        actions={
          <Button
            icon={<Plus />}
            onClick={() => {
              setItems([
                ...items,
                { id: crypto.randomUUID(), label: "其他", value: "" }
              ]);
              collapse(false);
            }}
          >
            添加词形
          </Button>
        }
      >
        <table className="example-rows">
          <thead>
            <tr>
              <th>排序</th>
              <th>词形类型</th>
              <th>拼写</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <SortableTableRow
                key={item.id}
                index={index}
                label={"拖动" + item.label}
                sorting={sorting}
              >
                <td>{item.label}</td>
                <td>
                  <Input
                    aria-label={item.label + "拼写"}
                    value={item.value}
                    onChange={(e) =>
                      setItems(
                        items.map((row) =>
                          row.id === item.id
                            ? { ...row, value: e.target.value }
                            : row
                        )
                      )
                    }
                  />
                </td>
                <td>
                  <Button
                    type="text"
                    icon={<Trash2 />}
                    disabled={items.length === 1}
                    aria-label={"删除" + item.label}
                    onClick={() =>
                      setItems(items.filter((row) => row.id !== item.id))
                    }
                  />
                </td>
              </SortableTableRow>
            ))}
          </tbody>
        </table>
      </EditorGroup>
    </EditorContainer>
  );
}
