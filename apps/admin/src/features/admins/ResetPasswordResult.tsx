import { useAccessTranslation, AccessText } from "../permissions/i18n";
// 重置密码结果弹窗：一次性展示临时密码（仅此一次返回），提供复制。
import { CopyIcon } from "lucide-react";
import { AccountModal } from "@/components/AccountModal";
import { Alert, Button } from "@nyaapet/ui/admin/display";
import { App } from "@nyaapet/ui/admin/overlays";
import { copyText } from "@/lib/clipboard";
import { useState } from "react";
import "./admin-management.css";

interface Props {
  /** 临时密码明文；null = 不展示。 */
  password: string | null;
  /** 目标管理员昵称（提示语用）。 */
  adminName?: string;
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
}

export function ResetPasswordResult({
  password,
  adminName,
  returnFocusTo,
  onClose
}: Props) {
  const { t } = useAccessTranslation();
  const { message } = App.useApp();
  const [confirmingClose, setConfirmingClose] = useState(false);

  // 自持复制并校验真实成败：不依赖 antd copyable 的静默成功态，避免非安全上下文下
  // 谎报「已复制」→ 操作者关窗后永久丢失这枚一次性密码。见 @/lib/clipboard 注释。
  const handleCopy = async () => {
    if (!password) return;
    if (await copyText(password)) {
      message.success(<AccessText message="temporary_password_copied" />);
    } else {
      message.warning(
        <AccessText message="could_not_copy_select_and_copy_the_password_below_manually" />
      );
    }
  };

  return (
    <AccountModal
      open={!!password}
      unmountFocusTarget={returnFocusTo}
      title={t("temporary_password_generated")}
      okText={t("i_have_copied_it")}
      onOk={onClose}
      onCancel={() => setConfirmingClose(true)}
      footer={(_, { OkBtn }) => <OkBtn />}
      destroyOnHidden
    >
      <Alert
        type="warning"
        showIcon
        title={t("this_password_is_shown_only_once")}
        description={
          adminName
            ? t("password_handoff", { name: adminName })
            : t("password_handoff_unnamed")
        }
      />
      {password && (
        <div className="admin-password-field">
          {/* 即使系统剪贴板不可用，也可整串选中并手动复制。 */}
          <code className="admin-password-value" dir="ltr">
            {password}
          </code>
          <Button
            icon={<CopyIcon aria-hidden />}
            onClick={() => void handleCopy()}
          >
            {t("copy_password")}
          </Button>
        </div>
      )}
      <AccountModal
        open={confirmingClose}
        title={t("password_close_title")}
        okText={t("password_close_anyway")}
        cancelText={t("password_return_to_copy")}
        okButtonProps={{ danger: true }}
        mask={{ closable: false }}
        onOk={() => {
          setConfirmingClose(false);
          onClose();
        }}
        onCancel={() => setConfirmingClose(false)}
      >
        {t("password_close_description")}
      </AccountModal>
    </AccountModal>
  );
}
