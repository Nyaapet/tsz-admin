import { Space, VoiceDisplayName } from "@nyaapet/ui/admin/display";

export default function Example() {
  return (
    <Space size="middle" wrap>
      <VoiceDisplayName
        displayName="Lily（莉莉）"
        gender="female"
        genderLabel="女声"
        secondary="英式"
      />
      <VoiceDisplayName
        displayName="James（詹姆斯）"
        gender="male"
        genderLabel="男声"
        secondary="美式"
      />
    </Space>
  );
}
