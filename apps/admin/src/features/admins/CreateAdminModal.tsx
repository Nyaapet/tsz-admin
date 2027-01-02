import { useAccessTranslation, AccessText } from "../permissions/i18n";
// 新建管理员弹窗（super_admin）：新账号手机号/昵称 + 当前超管手机确认码。
// 密码由后端生成、等级恒为 admin，前端不再收集；创建成功把一次性临时密码交父级展示。
// 校验对齐 Rust CreateAdminRequest：昵称禁 < > 及控制字符、手机号为大陆 11 位号码。
import { AccountModal } from "@/components/AccountModal";
import { App, pendingModalProps } from "@nyaapet/ui/admin/overlays";
import { Button, Space } from "@nyaapet/ui/admin/display";
import { Form, Input } from "@nyaapet/ui/admin/forms";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import type { CreateAdminInput } from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import { useReloadProtection } from "@tsz/shared/recovery";
import { useCreateAdmin, useRequestCreateAdminCode } from "./api";
import "./admin-management.css";
import { isAdminVerificationCode } from "../auth/verification-code";

interface FormValues {
  phone: string;
  display_name: string;
  code: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onPendingChange: (pending: boolean) => void;
  /** 创建成功：把后端生成的一次性临时密码交父级弹窗展示（复用重置密码弹窗）。 */
  onCreated: (result: { password: string; name: string }) => void;
}

// 昵称禁 < >（防注入）与控制/不可见字符——与后端 400 规则一致，前端预检省一次往返。
const DISPLAY_NAME_FORBIDDEN = /[<>\p{Cc}\p{Cf}]/u;

function CreateCodeInput({
  sending,
  onRequest,
  ...input
}: ComponentProps<typeof Input> & { sending: boolean; onRequest: () => void }) {
  const { t } = useAccessTranslation();
  return (
    <Space.Compact block className="admin-verification-code">
      <Input
        {...input}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        allowClear
      />
      <Button loading={sending} onClick={onRequest}>
        {t("get_code")}
      </Button>
    </Space.Compact>
  );
}

export function CreateAdminModal({
  open,
  onClose,
  onPendingChange,
  onCreated
}: Props) {
  const { t } = useAccessTranslation();
  const { message } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const phoneInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const createAdmin = useCreateAdmin();
  const requestCode = useRequestCreateAdminCode();
  const [hasInput, setHasInput] = useState(false);
  useReloadProtection(
    "admin-create",
    !open
      ? "clean"
      : createAdmin.isPending
        ? "saving"
        : hasInput
          ? "dirty"
          : "clean"
  );
  // isPending 要到下一次渲染才更新；ref 同步拦截同一帧内的重复提交。
  const submitInFlight = useRef(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof FormValues, "phone_taken" | "invalid_code">>
  >({});

  useEffect(() => {
    if (open) {
      form.resetFields();
      setFieldErrors({});
      setHasInput(false);
    }
  }, [open, form]);

  const sendCode = async () => {
    try {
      await requestCode.mutateAsync();
      message.success(
        <AccessText message="a_verification_code_was_sent_to_the_current_super_administrator_s" />
      );
    } catch (err) {
      if (err instanceof HttpError && err.status === 429) {
        message.warning(
          <AccessText message="too_many_requests_try_again_later" />
        );
        return;
      }
      message.error(
        err instanceof Error && err.message ? (
          err.message
        ) : (
          <AccessText message="could_not_send_the_verification_code" />
        )
      );
    }
  };

  const submit = async () => {
    if (submitInFlight.current) return;
    submitInFlight.current = true;
    onPendingChange(true);

    try {
      const values = await form.validateFields().catch(() => {
        const first = form.getFieldsError().find(({ errors }) => errors.length);
        const field = first?.name[0];
        if (field === "phone") phoneInput.current?.focus();
        if (field === "display_name") nameInput.current?.focus();
        if (field === "code") codeInput.current?.focus();
      });
      if (!values) return;
      setFieldErrors({});
      const input: CreateAdminInput = {
        phone: values.phone.trim(),
        display_name: values.display_name.trim(),
        code: values.code.trim()
      };
      try {
        const res = await createAdmin.mutateAsync(input);
        onCreated({
          password: res.temporary_password,
          name: res.admin.display_name
        });
        onClose();
      } catch (err) {
        // Rust 后端 409 表示新管理员手机号已存在。
        if (err instanceof HttpError && err.status === 409) {
          setFieldErrors({ phone: "phone_taken" });
          phoneInput.current?.focus();
          return;
        }
        if (
          err instanceof HttpError &&
          (err.code === "invalid_otp_code" ||
            (!err.code && err.status === 400 && err.message === "invalid code"))
        ) {
          setFieldErrors({ code: "invalid_code" });
          codeInput.current?.focus();
          return;
        }
        message.error(
          err instanceof Error && err.message ? (
            err.message
          ) : (
            <AccessText message="creation_failed" />
          )
        );
      }
    } finally {
      submitInFlight.current = false;
      onPendingChange(false);
    }
  };

  return (
    <AccountModal
      open={open}
      title={t("create_administrator")}
      okText={t("create")}
      cancelText={t("cancel")}
      {...pendingModalProps(createAdmin.isPending)}
      afterOpenChange={(visible) => {
        if (visible) phoneInput.current?.focus();
      }}
      onOk={() => void submit()}
      onCancel={() => {
        if (!createAdmin.isPending && !submitInFlight.current) onClose();
      }}
      destroyOnHidden
    >
      <Form
        name="admin-create"
        form={form}
        initialValues={{ phone: "", display_name: "", code: "" }}
        layout="vertical"
        requiredMark={false}
        className="account-modal-form"
        onValuesChange={(changed, values) => {
          setHasInput(Object.values(values).some(Boolean));
          setFieldErrors((current) => ({
            ...current,
            ...Object.fromEntries(
              Object.keys(changed).map((key) => [key, undefined])
            )
          }));
        }}
      >
        <Form.Item
          name="phone"
          validateFirst
          validateStatus={fieldErrors.phone ? "error" : undefined}
          help={
            fieldErrors.phone ? (
              <AccessText message="this_phone_number_is_already_in_use" />
            ) : undefined
          }
          label={t("phone_number")}
          rules={[
            {
              required: true,
              message: <AccessText message="enter_a_phone_number" />
            },
            {
              pattern: /^1[3-9]\d{9}$/,
              message: <AccessText message="invalid_admin_phone" />
            }
          ]}
        >
          <Input
            ref={phoneInput}
            inputMode="tel"
            autoComplete="off"
            placeholder={t("phone_number_for_sign_in")}
            allowClear
          />
        </Form.Item>
        <Form.Item
          name="display_name"
          validateFirst
          label={t("display_name")}
          rules={[
            {
              required: true,
              transform: (v: string) => v?.trim(),
              message: <AccessText message="enter_a_display_name" />
            },
            {
              max: 50,
              message: <AccessText message="at_most_50_characters" />
            },
            {
              message: (
                <AccessText message="display_names_cannot_contain_or_control_characters" />
              ),
              validator: (_, v: string) =>
                v && DISPLAY_NAME_FORBIDDEN.test(v)
                  ? Promise.reject(new Error("invalid_display_name"))
                  : Promise.resolve()
            }
          ]}
        >
          <Input
            ref={nameInput}
            placeholder={t("administrator_display_name")}
            autoComplete="off"
            allowClear
          />
        </Form.Item>
        <Form.Item
          name="code"
          validateFirst
          validateStatus={fieldErrors.code ? "error" : undefined}
          help={
            fieldErrors.code ? (
              <AccessText message="the_verification_code_is_invalid_or_has_expired" />
            ) : undefined
          }
          label={t("super_administrator_s_verification_code")}
          rules={[
            {
              required: true,
              message: <AccessText message="enter_the_verification_code" />
            },
            {
              validator: (_, value: string) =>
                isAdminVerificationCode(value)
                  ? Promise.resolve()
                  : Promise.reject(new Error("invalid_code")),
              message: <AccessText message="enter_a_valid_verification_code" />
            }
          ]}
        >
          <CreateCodeInput
            ref={codeInput}
            placeholder={t(
              "6_digit_code_sent_to_the_current_super_administrator_s_phone"
            )}
            sending={requestCode.isPending}
            onRequest={() => void sendCode()}
          />
        </Form.Item>
      </Form>
    </AccountModal>
  );
}
