import "./examples.css";
import { useState } from "react";
import {
  EditorContainer,
  EditorLayout,
  EditorSteps,
  EditorActions
} from "@nyaapet/ui/admin/editor";
import { Button, Card, Tag } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
const titles = ["词条信息", "词形与发音", "词义与例句", "预览与发布"];
export default function Steps() {
  const [current, choose] = useState("0");
  const [values, set] = useState(["light", "/laɪt/", "光，光线"]);
  const [saved, save] = useState(false);
  const index = Number(current);
  return (
    <EditorContainer className="catalog-example">
      <EditorLayout
        heading={<h2>编辑词条</h2>}
        tools={
          <Tag color={saved ? "success" : "default"}>
            {saved ? "已保存" : "草稿"}
          </Tag>
        }
        steps={
          <EditorSteps
            label="编辑步骤"
            current={current}
            onChange={choose}
            items={titles.map((title, i) => ({
              key: String(i),
              title,
              completed: i < index
            }))}
          />
        }
      >
        <Card title={<h2>{titles[index]}</h2>}>
          {index === 3 ? (
            <p className="example-reading">{values.join("　")}</p>
          ) : (
            <Input
              aria-label={titles[index]}
              value={values[index]}
              onChange={(e) => {
                set(
                  values.map((value, i) =>
                    index === i ? e.target.value : value
                  )
                );
                save(false);
              }}
            />
          )}
        </Card>
        <EditorActions
          inline
          status={
            saved ? "已保存到本次预览" : "第 " + (index + 1) + " 步，共 4 步"
          }
        >
          <Button
            disabled={index === 0}
            icon={<ArrowLeft />}
            onClick={() => choose(String(index - 1))}
          >
            上一步
          </Button>
          {index < 3 ? (
            <Button onClick={() => choose(String(index + 1))}>
              下一步
              <ArrowRight />
            </Button>
          ) : (
            <Button icon={<Check />} onClick={() => save(true)}>
              保存示例
            </Button>
          )}
        </EditorActions>
      </EditorLayout>
    </EditorContainer>
  );
}
