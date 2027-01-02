import { UserRound } from "lucide-react";
import { Avatar, Space } from "@nyaapet/ui/admin/display";
export default function Example() {
  return (
    <Space>
      <Avatar size="small">林</Avatar>
      <Avatar>周</Avatar>
      <Avatar size="large" icon={<UserRound size={20} aria-hidden />} />
    </Space>
  );
}
