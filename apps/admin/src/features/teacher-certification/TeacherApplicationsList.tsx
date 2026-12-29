import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { RotateCwIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import type { TeacherApplication, TeacherApplicationStatus } from "@tsz/types";
import {
  Breadcrumb,
  Button,
  Card,
  Flex,
  PageHeader,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Form, Input, Segmented } from "@tsz/ui/admin/forms";
import { Drawer } from "@tsz/ui/admin/overlays";
import { TeacherApplicationDetailPanel } from "./TeacherApplicationDetail";
import { useState } from "react";
import { api } from "@/lib/auth";
import { useTeacherTranslation } from "./i18n";
import "./teacher-certification.css";

type TeacherApplicationListItem = TeacherApplication & {
  material_status?: "complete" | "incomplete" | "restricted";
  material_uploaded_count?: number | null;
  material_required_count?: number | null;
};

const statuses: Record<TeacherApplicationStatus, { color: string }> = {
  pending: { color: "warning" },
  approved: { color: "success" },
  rejected: { color: "error" },
  revoked: { color: "default" }
};

function formatSubmittedAt(value: string) {
  const delta = Date.now() - new Date(value).getTime();
  const minutes = Math.max(0, Math.floor(delta / 60000));
  if (minutes < 60) return `${minutes || 1} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Date(value).toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai"
  });
}

function maskContact(contact: string) {
  const [local, domain] = contact.split("@");
  if (domain) return `${local?.slice(0, 1) ?? ""}•••@${domain}`;
  const digits = contact.replace(/\D/g, "");
  if (digits.length >= 7) return `${digits.slice(0, 3)}••••${digits.slice(-2)}`;
  return contact;
}

export function TeacherApplicationsList() {
  const { t } = useTeacherTranslation();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState<TeacherApplicationStatus | undefined>(
    "pending"
  );
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedApplicationId, setSelectedApplicationId] = useState<string>();
  const listApplications = (
    nextPage: number,
    nextPageSize: number,
    nextStatus?: TeacherApplicationStatus,
    nextSearch = ""
  ) => {
    const list = api.teacherCertification.list as unknown as (
      page: number,
      pageSize: number,
      status?: TeacherApplicationStatus,
      search?: string
    ) => Promise<{ items: TeacherApplicationListItem[]; total: number }>;
    return nextSearch
      ? list(nextPage, nextPageSize, nextStatus, nextSearch)
      : list(nextPage, nextPageSize, nextStatus);
  };
  const query = useQuery({
    queryKey: ["teacher-applications", page, pageSize, status, search],
    refetchOnMount: "always",
    queryFn: () => listApplications(page, pageSize, status, search)
  });
  const rows = query.data?.items ?? [];

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setStatus("pending");
    setPage(1);
  }

  return (
    <Flex vertical gap={16} className="teacher-review-list-page">
      <PageHeader
        title={t("title")}
        breadcrumb={
          <Breadcrumb
            aria-label={t("breadcrumb")}
            items={[{ title: t("reviews") }]}
          />
        }
        actions={
          <Button
            icon={<RotateCwIcon />}
            loading={query.isRefetching}
            onClick={() => void query.refetch()}
          >
            {t("refresh")}
          </Button>
        }
      />
      <Segmented
        aria-label={t("review_status")}
        value={status ?? "all"}
        options={[
          { value: "pending", label: t("pending") },
          { value: "approved", label: t("approved") },
          { value: "rejected", label: t("rejected") },
          { value: "revoked", label: t("revoked") },
          { value: "all", label: t("all_statuses") }
        ]}
        onChange={(value) => {
          setStatus(
            value === "all" ? undefined : (value as TeacherApplicationStatus)
          );
          setPage(1);
        }}
      />
      <Card size="small" className="teacher-review-list-card">
        <Table<TeacherApplicationListItem>
          toolbar={
            <Form
              className="admin-filter-form"
              colon={false}
              layout="inline"
              onFinish={() => {
                setSearch(searchInput.trim());
                setPage(1);
              }}
            >
              <Form.Item label={t("search")}>
                <Input
                  aria-label={t("search_placeholder")}
                  value={searchInput}
                  allowClear
                  placeholder={t("search_placeholder")}
                  onChange={(event) => setSearchInput(event.target.value)}
                />
              </Form.Item>
              <Form.Item>
                <Button htmlType="submit">{t("search_action")}</Button>
              </Form.Item>
            </Form>
          }
          tableId="teacher-applications"
          locale={{
            emptyText: (
              <TableEmptyState
                message={t(
                  status === "pending"
                    ? "empty_pending"
                    : status
                      ? "empty_status"
                      : "empty"
                )}
                filtered={Boolean(search)}
                filteredMessage={t("empty_search")}
                onResetFilters={resetFilters}
              />
            )
          }}
          rowKey="id"
          loading={query.isPending}
          refreshing={query.isRefetching}
          dataSource={rows}
          rowClassName="teacher-review-list-row"
          scroll={{ x: 820 }}
          pagination={{
            current: page,
            pageSize,
            total: query.data?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            onChange: (next, size) => {
              setPage(next);
              setPageSize(size);
            }
          }}
          columns={[
            {
              title: t("name"),
              key: "identity",
              render: (_, row) => (
                <div className="teacher-review-identity">
                  <Typography.Text strong>{row.real_name}</Typography.Text>
                  <Typography.Text type="secondary">
                    {maskContact(row.contact)}
                  </Typography.Text>
                </div>
              )
            },
            {
              title: t("contact"),
              dataIndex: "contact"
            },
            {
              title: t("submitted"),
              dataIndex: "submitted_at",
              render: (value: string) => formatSubmittedAt(value)
            },
            {
              title: t("materials"),
              key: "materials",
              render: (_, row) => {
                const uploaded = row.material_uploaded_count;
                const required = row.material_required_count;
                return row.material_status === "complete" ||
                  row.material_status === "incomplete"
                  ? uploaded !== null && required !== null
                    ? `${uploaded}/${required}`
                    : t("material_restricted")
                  : t("material_restricted");
              }
            },
            {
              title: t("status"),
              dataIndex: "status",
              render: (value: TeacherApplicationStatus) => (
                <Tag color={statuses[value].color}>{t(value)}</Tag>
              )
            },
            {
              title: t("actions"),
              key: "actions",
              render: (_, row) => (
                <Button
                  type="link"
                  onClick={() => setSelectedApplicationId(row.id)}
                >
                  {t("view")}
                </Button>
              )
            }
          ]}
        />
      </Card>
      <Drawer
        title={t("detail_title")}
        open={Boolean(selectedApplicationId)}
        onClose={() => setSelectedApplicationId(undefined)}
        size={800}
        destroyOnHidden
      >
        {selectedApplicationId && (
          <TeacherApplicationDetailPanel
            applicationId={selectedApplicationId}
            onClose={() => setSelectedApplicationId(undefined)}
          />
        )}
      </Drawer>
    </Flex>
  );
}
