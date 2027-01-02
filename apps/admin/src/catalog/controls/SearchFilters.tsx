import { useState } from "react";
import { SearchFilters, EditorContainer } from "@nyaapet/ui/admin/editor";
import { Button, Flex } from "@nyaapet/ui/admin/display";
import { Input, Checkbox, Form, Segmented } from "@nyaapet/ui/admin/forms";

type Filters = { project?: string; owner?: string; mine?: boolean };

export default function Example() {
  const [mode, setMode] = useState("全部常显");
  const [expanded, toggle] = useState(false);
  const [filter, set] = useState("");
  const wrap = mode === "全部常显";
  const fields = (
    <>
      <Form.Item label="项目名称" name="project" noStyle={!wrap}>
        <Input aria-label="项目名称" placeholder="项目名称" />
      </Form.Item>
      <Form.Item label="负责人" name="owner" noStyle={!wrap}>
        <Input aria-label="负责人" placeholder="负责人" />
      </Form.Item>
    </>
  );
  const extra = (
    <Form.Item
      name="mine"
      label="收藏状态"
      valuePropName="checked"
      noStyle={!wrap}
    >
      <Checkbox>仅收藏</Checkbox>
    </Form.Item>
  );
  const actions = <Button htmlType="submit">应用</Button>;
  return (
    <EditorContainer>
      <Flex vertical gap="middle">
        <Flex>
          <Segmented
            aria-label="筛选布局"
            value={mode}
            options={["全部常显", "高级筛选"]}
            onChange={setMode}
          />
        </Flex>
        <Form<Filters>
          layout="vertical"
          colon={false}
          onFinish={({ project, owner, mine }) =>
            set(
              [project, owner, mine && "已收藏"].filter(Boolean).join(" · ") ||
                "全部项目"
            )
          }
        >
          {wrap ? (
            <SearchFilters layout="wrap" actions={actions}>
              {fields}
              {extra}
            </SearchFilters>
          ) : (
            <SearchFilters
              expanded={expanded}
              onToggle={() => toggle(!expanded)}
              actions={actions}
              advanced={extra}
            >
              {fields}
            </SearchFilters>
          )}
        </Form>
        {filter && <output>{filter}</output>}
      </Flex>
    </EditorContainer>
  );
}
