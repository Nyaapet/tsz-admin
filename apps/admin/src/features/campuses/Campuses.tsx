import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HttpError } from "@tsz/api-client";
import {
  Alert,
  Breadcrumb,
  Button,
  Card,
  Flex,
  PageHeader,
  Space,
  Tag
} from "@tsz/ui/admin/display";
import { Form, Input } from "@tsz/ui/admin/forms";
import { App, Modal } from "@tsz/ui/admin/overlays";
import type { TableColumnsType } from "@tsz/ui/admin/table";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { campusApi, type Campus, useAuthStore } from "@/lib/auth";
import { useCampusTranslation } from "./i18n";

type Action =
  { kind: "create" } | { kind: "rename" | "toggle"; campus: Campus };

export function CampusesPage() {
  const { t } = useCampusTranslation();
  const { message } = App.useApp();
  const adminId = useAuthStore((s) => s.profile?.id);
  const client = useQueryClient();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [action, setAction] = useState<Action>();
  const [name, setName] = useState("");
  const queryKey = ["admin-campuses", adminId];
  const list = useQuery({
    queryKey: [...queryKey, q, page, pageSize],
    queryFn: ({ signal }) => campusApi.list(q, page, pageSize, signal)
  });
  function reset() {
    setInput("");
    setQ("");
    setPage(1);
  }
  const save = useMutation({
    mutationFn: (current: Action) => {
      if (current.kind === "create") return campusApi.create(name.trim());
      return campusApi.update(
        current.campus.id,
        current.kind === "rename"
          ? { name: name.trim() }
          : { enabled: !current.campus.enabled }
      );
    },
    onSuccess: (result, current) => {
      void message.success(t("saved"));
      setAction(undefined);
      if (current.kind === "create") reset();
      else if (current.kind === "rename" && q) {
        setInput(result.name);
        setQ(result.name);
        setPage(1);
      }
      void client.invalidateQueries({ queryKey });
    }
  });
  function open(current: Action) {
    save.reset();
    setName(current.kind === "rename" ? current.campus.name : "");
    setAction(current);
  }
  const columns: TableColumnsType<Campus> = [
    { title: t("name"), dataIndex: "name", ellipsis: true },
    {
      title: t("status"),
      dataIndex: "enabled",
      width: 120,
      render: (enabled: boolean) => (
        <Tag color={enabled ? "success" : "default"}>
          {t(enabled ? "enabled" : "disabled")}
        </Tag>
      )
    },
    {
      title: t("actions"),
      key: "actions",
      width: 180,
      render: (_, campus) => (
        <Space>
          <Button
            type="link"
            size="small"
            onClick={() => open({ kind: "rename", campus })}
          >
            {t("rename")}
          </Button>
          <Button
            type="link"
            size="small"
            danger={campus.enabled}
            onClick={() => open({ kind: "toggle", campus })}
          >
            {t(campus.enabled ? "disable" : "enable")}
          </Button>
        </Space>
      )
    }
  ];
  const toggle = action?.kind === "toggle" ? action.campus : undefined;
  const valid =
    !!toggle ||
    (!!name.trim() &&
      (action?.kind !== "rename" || name.trim() !== action.campus.name));
  function submit() {
    if (action && valid && !save.isPending) save.mutate(action);
  }
  return (
    <Flex vertical gap={16}>
      <PageHeader
        title={t("title")}
        breadcrumb={<Breadcrumb items={[{ title: t("group") }]} />}
        actions={
          <Button type="primary" onClick={() => open({ kind: "create" })}>
            {t("add")}
          </Button>
        }
      />
      <Card size="small" className="admin-filter-card">
        <Form
          layout="inline"
          className="admin-filter-form"
          colon={false}
          onFinish={() => {
            setPage(1);
            setQ(input.trim());
          }}
        >
          <Form.Item label={t("name")}>
            <Input
              aria-label={t("name")}
              value={input}
              maxLength={100}
              allowClear
              onChange={(e) => setInput(e.target.value)}
            />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button htmlType="submit" loading={list.isFetching}>
                {t("search")}
              </Button>
              <Button onClick={reset}>{t("reset")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>
      <Card size="small" loading={list.isPending}>
        {list.isError ? (
          <Alert
            type="error"
            title={t("load_failed")}
            action={
              <Button onClick={() => void list.refetch()}>{t("retry")}</Button>
            }
          />
        ) : (
          <AdminTable<Campus>
            tableId="campuses"
            rowKey="id"
            columns={columns}
            scroll={{ x: 540 }}
            size="middle"
            locale={{
              emptyText: (
                <TableEmptyState
                  message={t("empty")}
                  filtered={!!q}
                  onResetFilters={reset}
                />
              )
            }}
            dataSource={list.data?.items ?? []}
            loading={list.isFetching}
            pagination={{
              current: page,
              pageSize,
              total: list.data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              onChange: (next, size) => {
                setPageSize(size);
                setPage(size === pageSize ? next : 1);
              }
            }}
          />
        )}
      </Card>
      {action && (
        <Modal
          open
          width="min(480px, calc(100vw - 32px))"
          title={
            toggle
              ? t(toggle.enabled ? "confirm_disable" : "confirm_enable", {
                  name: toggle.name
                })
              : t(action.kind === "create" ? "add" : "rename_title")
          }
          okText={toggle ? t(toggle.enabled ? "disable" : "enable") : t("save")}
          cancelText={t("cancel")}
          confirmLoading={save.isPending}
          okButtonProps={{ danger: toggle?.enabled, disabled: !valid }}
          cancelButtonProps={{ disabled: save.isPending }}
          closable={!save.isPending}
          keyboard={!save.isPending}
          mask={{ closable: !save.isPending }}
          onCancel={() => {
            if (!save.isPending) setAction(undefined);
          }}
          onOk={submit}
        >
          <Flex vertical gap={12}>
            {toggle ? (
              <p>{t(toggle.enabled ? "disable_note" : "enable_note")}</p>
            ) : (
              <>
                <Form layout="vertical" onFinish={submit}>
                  <Form.Item label={t("name")}>
                    <Input
                      autoFocus
                      aria-label={t("name")}
                      value={name}
                      disabled={save.isPending}
                      onChange={(e) => {
                        setName(
                          Array.from(e.target.value).slice(0, 50).join("")
                        );
                        if (save.isError) save.reset();
                      }}
                    />
                  </Form.Item>
                </Form>
                {action.kind === "rename" && <p>{t("rename_note")}</p>}
              </>
            )}
            {save.isError && (
              <Alert
                type="error"
                title={t(
                  save.error instanceof HttpError && save.error.status === 409
                    ? "duplicate"
                    : "save_failed"
                )}
              />
            )}
          </Flex>
        </Modal>
      )}
    </Flex>
  );
}
