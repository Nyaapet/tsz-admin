import { DirectoryBadge } from "@nyaapet/ui/admin/editor";
import { Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Space>
      <DirectoryBadge color="processing">公开</DirectoryBadge>
      <DirectoryBadge color="success">团队</DirectoryBadge>
      <DirectoryBadge>私有</DirectoryBadge>
    </Space>
  );
}
