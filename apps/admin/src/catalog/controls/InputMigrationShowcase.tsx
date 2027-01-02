import { useRef, useState } from "react";
import { AtSign, Search } from "lucide-react";
import { Button, Card, Flex, Tag } from "@nyaapet/ui/admin/display";
import { Input, type TextAreaRef } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const descriptionRef = useRef<TextAreaRef>(null);
  const [description, setDescription] = useState("");
  const [searchResult, setSearchResult] = useState("");

  return (
    <Flex vertical gap="large">
      <Card title="单行输入">
        <Flex vertical gap="middle">
          <Input
            aria-label="邮箱地址"
            prefix={<AtSign size={16} aria-hidden="true" />}
            suffix={<span>邮箱</span>}
            placeholder="输入邮箱地址"
            allowClear
          />
          <Input
            aria-label="网站地址"
            addonBefore="https://"
            addonAfter=".com"
            defaultValue="example"
          />
        </Flex>
      </Card>

      <Card title="密码输入">
        <Input.Password
          aria-label="登录密码"
          placeholder="输入密码"
          defaultValue="example-password"
        />
      </Card>

      <Card title="提交式搜索">
        <Flex vertical gap="small">
          <Input.Search
            aria-label="搜索项目"
            placeholder="输入项目名称"
            allowClear
            enterButton="搜索"
            onSearch={(value) => setSearchResult(value.trim())}
          />
          <output aria-live="polite">
            {searchResult ? `最近搜索：${searchResult}` : "等待搜索"}
          </output>
        </Flex>
      </Card>

      <Card title="多行文本与 ref">
        <Flex vertical gap="small">
          <Input.TextArea
            ref={descriptionRef}
            aria-label="补充说明"
            placeholder="输入多行说明"
            autoSize={{ minRows: 3, maxRows: 6 }}
            maxLength={120}
            showCount
            allowClear
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <Button type="text" onClick={() => descriptionRef.current?.focus()}>
            聚焦说明输入框
          </Button>
        </Flex>
      </Card>

      <Card title="验证码连体控件">
        <Flex vertical gap="small">
          <Input
            aria-label="短信验证码"
            placeholder="输入验证码"
            inputMode="numeric"
            addonAfter={<Button type="text">获取验证码</Button>}
          />
          <Tag color="info">
            <Search size={13} aria-hidden="true" />
            连体控件可复用 Space.Compact
          </Tag>
        </Flex>
      </Card>
    </Flex>
  );
}
