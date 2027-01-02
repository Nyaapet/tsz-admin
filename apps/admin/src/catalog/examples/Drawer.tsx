import "./examples.css";
import { EditorContainer } from "@nyaapet/ui/admin/editor";
import { useState } from "react";
import { Button, Card, Space } from "@nyaapet/ui/admin/display";
import { Drawer } from "@nyaapet/ui/admin/overlays";
import { Input } from "@nyaapet/ui/admin/forms";
import { Pencil } from "lucide-react";
export default function EditDrawer() {
  const [text, save] = useState("The morning light came through the window.");
  const [draft, edit] = useState<string>();
  const close = () => edit(undefined);
  return (
    <EditorContainer className="catalog-example">
      <Card
        title={<h2>例句</h2>}
        extra={
          <Button icon={<Pencil />} onClick={() => edit(text)}>
            编辑例句
          </Button>
        }
      >
        <p className="example-reading">{text}</p>
        <Drawer
          title="编辑例句"
          titleNote="light · 名词"
          size={640}
          open={draft !== undefined}
          onClose={close}
          footer={
            <Space>
              <Button onClick={close}>取消</Button>
              <Button
                disabled={!draft?.trim()}
                onClick={() => {
                  if (draft) {
                    save(draft);
                    close();
                  }
                }}
              >
                应用
              </Button>
            </Space>
          }
        >
          <Input.TextArea
            aria-label="例句"
            rows={3}
            value={draft ?? ""}
            onChange={(e) => edit(e.target.value)}
          />
        </Drawer>
      </Card>
    </EditorContainer>
  );
}
