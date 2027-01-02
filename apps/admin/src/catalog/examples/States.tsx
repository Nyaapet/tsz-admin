import "./examples.css";
import { EditorContainer } from "@nyaapet/ui/admin/editor";
import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Empty,
  Skeleton,
  Tag
} from "@nyaapet/ui/admin/display";
import { Segmented } from "@nyaapet/ui/admin/forms";
export default function States() {
  const [state, set] = useState("已加载");
  return (
    <EditorContainer className="catalog-example">
      <Card
        title={<h2>词条列表</h2>}
        extra={
          <Segmented
            aria-label="列表状态"
            options={["已加载", "加载中", "空结果", "失败"]}
            value={state}
            onChange={set}
          />
        }
      >
        {state === "加载中" ? (
          <Skeleton active />
        ) : state === "空结果" ? (
          <Empty description="没有符合条件的词条" />
        ) : state === "失败" ? (
          <Alert
            type="error"
            showIcon
            title="词条加载失败"
            description="连接已中断，请重试。"
            action={<Button onClick={() => set("已加载")}>重试</Button>}
          />
        ) : (
          <>
            <div className="example-result">
              <Tag color="success">已发布</Tag>light　光，光线
            </div>
            <div className="example-result">
              <Tag color="warning">待核对</Tag>bright　明亮的
            </div>
            <div className="example-result">
              <Tag color="processing">处理中</Tag>sunlight　日光
            </div>
          </>
        )}
      </Card>
    </EditorContainer>
  );
}
