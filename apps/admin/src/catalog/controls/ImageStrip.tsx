import { useState } from "react";
import { ImageStrip } from "@nyaapet/ui/admin/controls";
import { Button, Space } from "@nyaapet/ui/admin/display";

const samples = ["横向排版", "纵向排版"].map((name, index) => {
  const boxes = index
    ? '<path d="M12 12h136v30H12zM12 50h136v38H12z"/>'
    : '<path d="M12 12h44v76H12zM64 12h84v76H64z"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 100" fill="slategray">' +
    boxes +
    "</svg>";
  return {
    id: name,
    name,
    src: "data:image/svg+xml," + encodeURIComponent(svg)
  };
});
export default function Example() {
  const [items, set] = useState(samples);
  return (
    <Space wrap>
      <ImageStrip
        items={items}
        onRemove={(id) => set(items.filter((item) => item.id !== id))}
      />
      {items.length < samples.length && (
        <Button type="text" onClick={() => set(samples)}>
          还原
        </Button>
      )}
    </Space>
  );
}
