import { DirectoryBadge } from "@tsz/ui/admin/editor";
import { Space } from "@tsz/ui/admin/display";

export default function Example() {
  return (
    <Space>
      <DirectoryBadge color="processing">公开</DirectoryBadge>
      <DirectoryBadge color="success">团队</DirectoryBadge>
      <DirectoryBadge>私有</DirectoryBadge>
    </Space>
  );
}
