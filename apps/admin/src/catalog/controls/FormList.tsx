import { useId } from "react";
import { Plus, Minus } from "lucide-react";
import { Button, Flex, Space } from "@nyaapet/ui/admin/display";
import { Form, Input } from "@nyaapet/ui/admin/forms";

export default function Example() {
  const name = useId();
  return (
    <Form
      component={false}
      name={name}
      initialValues={{ steps: ["初稿", "复核"] }}
    >
      <Form.List name="steps">
        {(fields, { add, remove }) => (
          <Flex vertical gap="small">
            {fields.map(({ name, key }, index) => (
              <Space.Compact block key={key}>
                <Form.Item name={name} noStyle>
                  <Input
                    aria-label={"步骤 " + (index + 1)}
                    placeholder="步骤名称"
                  />
                </Form.Item>
                <Button
                  aria-label={"移除步骤 " + (index + 1)}
                  icon={<Minus />}
                  disabled={fields.length === 1 || undefined}
                  onClick={() => remove(name)}
                />
              </Space.Compact>
            ))}
            <Button
              icon={<Plus />}
              disabled={fields.length >= 5 || undefined}
              onClick={() => add("")}
            >
              添加步骤
            </Button>
          </Flex>
        )}
      </Form.List>
    </Form>
  );
}
