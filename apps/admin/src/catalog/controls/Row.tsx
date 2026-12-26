import { Row, Col } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";

export default function Example() {
  return (
    <Row gutter={[16, 12]}>
      <Col xs={24} md={12} xl={16}>
        <Input aria-label="项目名称" placeholder="项目名称" />
      </Col>
      <Col xs={24} md={12} xl={8}>
        <Input aria-label="编号" placeholder="编号" />
      </Col>
    </Row>
  );
}
