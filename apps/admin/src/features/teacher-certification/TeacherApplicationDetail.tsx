import { useReloadProtection } from "@tsz/shared/recovery";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CertificationFile, TeacherApplication } from "@tsz/types";
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Flex,
  Image,
  RetryAlert,
  Space,
  Spin,
  Tag,
  Typography
} from "@nyaapet/ui/admin/display";
import { App, Modal } from "@nyaapet/ui/admin/overlays";
import { Form, Input } from "@nyaapet/ui/admin/forms";
import { useEffect, useState } from "react";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { useTeacherTranslation, TeacherText, TeacherError } from "./i18n";
import { RevokeTeacherButton } from "./RevokeTeacherButton";
import "./teacher-certification.css";

const statusColors = {
  pending: "warning",
  approved: "success",
  rejected: "error",
  revoked: "default"
} as const;

function PrivateMaterial({ file }: { file: CertificationFile }) {
  const { t } = useTeacherTranslation();
  const allowed = usePermission(
    file.kind === "id_front" || file.kind === "id_back"
      ? "teacherapply.read_identity"
      : "teacherapply.read_certificates"
  );
  const owner = useAuthStore((state) => state.profile?.id);
  const [preview, setPreview] = useState<{
    id: string;
    owner?: string;
    url?: string;
    failed?: boolean;
  }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    let url: string | undefined;
    void api.teacherCertification
      .file(file.id, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ id: file.id, owner, url });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setPreview({ id: file.id, owner, failed: true });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, owner, attempt, allowed]);
  const current =
    preview?.id === file.id && preview.owner === owner ? preview : undefined;
  if (!allowed) return null;
  return (
    <div className="teacher-detail-material">
      <Typography.Text type="secondary">{t(file.kind)}</Typography.Text>
      <div className="teacher-detail-material-preview">
        {current?.url ? (
          <Image
            src={current.url}
            alt={t(file.kind)}
            width={160}
            height={120}
            style={{ objectFit: "contain" }}
          />
        ) : current?.failed ? (
          <Button onClick={() => setAttempt((value) => value + 1)}>
            {t("reread")}
          </Button>
        ) : (
          <Spin />
        )}
      </div>
    </div>
  );
}

export function TeacherApplicationDetailPanel({
  applicationId,
  onClose
}: {
  applicationId: string;
  onClose: () => void;
}) {
  const { t } = useTeacherTranslation();
  const canReview = usePermission("teacherapply.review");
  const canReadCertificates = usePermission("teacherapply.read_certificates");
  const canReadIdentity = usePermission("teacherapply.read_identity");
  const client = useQueryClient();
  const { message } = App.useApp();
  const [action, setAction] = useState<{
    application: TeacherApplication;
    decision: "approve" | "reject";
  }>();
  const [hasReason, setHasReason] = useState(false);
  const [form] = Form.useForm<{ reason?: string }>();
  const detail = useQuery({
    queryKey: ["teacher-application", applicationId],
    queryFn: () => api.teacherCertification.detail(applicationId),
    enabled: Boolean(applicationId)
  });
  const mutation = useMutation({
    mutationFn: ({ reason }: { reason?: string }) =>
      api.teacherCertification.review(
        action!.application.id,
        action!.decision,
        reason?.trim()
      ),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["teacher-application"] }),
        client.invalidateQueries({ queryKey: ["teacher-applications"] }),
        client.invalidateQueries({ queryKey: ["admin-users"] })
      ]);
      setAction(undefined);
      void message.success(<TeacherText message="success" />);
    }
  });
  useReloadProtection(
    "teacher-review-detail",
    mutation.isPending
      ? "saving"
      : action?.decision === "reject" && hasReason
        ? "dirty"
        : "clean"
  );
  const application = detail.data?.application;

  function beginReview(decision: "approve" | "reject") {
    if (!application) return;
    form.resetFields();
    setHasReason(false);
    mutation.reset();
    setAction({ application, decision });
  }

  if (detail.isPending) return <Spin />;
  if (detail.isError)
    return (
      <RetryAlert
        title={<TeacherError error={detail.error} />}
        retryLabel={t("retry")}
        onRetry={() => void detail.refetch()}
      />
    );
  if (!application) return <Empty />;

  return (
    <div className="teacher-detail-drawer-content">
      <div className="teacher-detail-heading">
        <div>
          <Typography.Text type="secondary">{t("review")}</Typography.Text>
          <h2>{application.real_name}</h2>
          <Typography.Text type="secondary">
            {application.contact}
          </Typography.Text>
        </div>
        <Tag color={statusColors[application.status]}>
          {t(application.status)}
        </Tag>
      </div>
      <Descriptions
        column={1}
        bordered
        items={[
          { key: "name", label: t("name"), children: application.real_name },
          {
            key: "contact",
            label: t("contact"),
            children: application.contact
          },
          {
            key: "status",
            label: t("status"),
            children: t(application.status)
          },
          {
            key: "statement",
            label: t("statement"),
            children: (
              <div className="teacher-detail-statement">
                {application.statement}
              </div>
            )
          },
          ...(application.review_reason
            ? [
                {
                  key: "review",
                  label: t("review_reason"),
                  children: application.review_reason
                }
              ]
            : []),
          ...(application.revoke_reason
            ? [
                {
                  key: "revoke",
                  label: t("revoke_reason"),
                  children: application.revoke_reason
                }
              ]
            : [])
        ]}
      />
      <section className="teacher-detail-section">
        <Typography.Text type="secondary">{t("materials")}</Typography.Text>
        {canReadCertificates || canReadIdentity ? (
          <Image.PreviewGroup>
            <Flex wrap gap={16} className="teacher-detail-materials">
              {detail.data.files.map((file) => (
                <PrivateMaterial key={file.id} file={file} />
              ))}
            </Flex>
          </Image.PreviewGroup>
        ) : (
          <Alert type="info" title={t("no_material_access")} />
        )}
      </section>
      <footer className="teacher-detail-actions">
        <Button onClick={onClose}>{t("back_to_list")}</Button>
        <Space>
          {canReview && application.status === "pending" && (
            <>
              <Button danger onClick={() => beginReview("reject")}>
                {t("reject")}
              </Button>
              <Button type="primary" onClick={() => beginReview("approve")}>
                {t("approve")}
              </Button>
            </>
          )}
          {application.status === "approved" && (
            <RevokeTeacherButton userId={application.user_id} />
          )}
        </Space>
      </footer>
      <Modal
        title={t(
          action?.decision === "approve" ? "approve_title" : "reject_title"
        )}
        open={Boolean(action)}
        confirmLoading={mutation.isPending}
        okText={t(
          action?.decision === "approve" ? "confirm_approve" : "confirm_reject"
        )}
        cancelText={t("cancel")}
        onOk={() => form.submit()}
        onCancel={() => !mutation.isPending && setAction(undefined)}
        destroyOnHidden
      >
        {action?.decision === "approve" && <p>{t("approve_help")}</p>}
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          onValuesChange={(_, values) =>
            setHasReason(Boolean(values.reason?.trim()))
          }
          onFinish={(value) => canReview && mutation.mutate(value)}
        >
          {action?.decision === "reject" && (
            <Form.Item
              name="reason"
              label={t("rejection_reason")}
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: <TeacherText message="reason_required" />
                },
                {
                  max: 2000,
                  message: (
                    <TeacherText message="reason_max" params={{ max: 2000 }} />
                  )
                }
              ]}
            >
              <Input.TextArea
                rows={4}
                maxLength={2000}
                showCount
                disabled={mutation.isPending}
              />
            </Form.Item>
          )}
        </Form>
        {mutation.error && (
          <Alert
            type="error"
            title={<TeacherError error={mutation.error} />}
            showIcon
          />
        )}
      </Modal>
    </div>
  );
}
