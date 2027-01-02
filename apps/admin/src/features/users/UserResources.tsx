import { useUserTranslation } from "./i18n";
import { AccountModal, AccountModalTarget } from "@/components/AccountModal";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from "react";
import dayjs from "dayjs";
import { useQuery } from "@tanstack/react-query";
import {
  RetryAlert,
  Button,
  Card,
  Empty,
  Image,
  Spin,
  Typography
} from "@nyaapet/ui/admin/display";
import { SettingRow } from "@nyaapet/ui/admin/controls";
import { Segmented } from "@nyaapet/ui/admin/forms";
import { ChevronRight, Coins, FileBadge, RefreshCw } from "lucide-react";
import type { CertificationFile } from "@tsz/types";
import { HttpError } from "@tsz/api-client";
import { api, usePermission } from "@/lib/auth";
import "./user-resources.css";

const walletKey = (userId: string) =>
  ["admin-users", "wallet", userId] as const;
const identityKey = (userId: string) =>
  ["admin-users", "identity", userId] as const;

function sourceLabel(
  source: string,
  t: ReturnType<typeof useUserTranslation>["t"]
) {
  switch (source) {
    case "manual_reward":
    case "learning_reward":
      return t("source_reward");
    case "manual_purchase":
      return t("source_purchase");
    case "transfer":
      return t("source_transfer");
    case "account_closure_forfeit":
      return t("source_forfeit");
    default:
      return t("source_system");
  }
}

function useUserWallet(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: walletKey(userId),
    enabled,
    staleTime: 30_000,
    queryFn: () => api.users.wallet(userId)
  });
}

function WalletBalance({ query }: { query: ReturnType<typeof useUserWallet> }) {
  const { t } = useUserTranslation();
  if (query.isPending) return <Spin size="small" />;
  if (query.isError)
    return (
      <span className="user-resource-error">
        <Typography.Text type="danger">{t("balance_failed")}</Typography.Text>
        <Button
          type="text"
          size="small"
          icon={<RefreshCw />}
          aria-label={t("retry")}
          onClick={() => void query.refetch()}
        />
      </span>
    );
  const { balance } = query.data;
  return (
    <span className="user-coin-amount">
      {t(balance === "1" ? "coin_balance_one" : "coin_balance_other", {
        balance
      })}
    </span>
  );
}

function WalletResourceRow({
  userId,
  canReadBalance,
  canReadEntries,
  onOpenBills
}: {
  userId: string;
  canReadBalance: boolean;
  canReadEntries: boolean;
  onOpenBills: () => void;
}) {
  const { t } = useUserTranslation();
  const query = useUserWallet(userId, canReadBalance);
  return (
    <SettingRow
      className="user-resource-row"
      title={
        <span className="user-resource-name">
          <Coins aria-hidden />
          {t(canReadBalance ? "wallet_title" : "bills_title")}
        </span>
      }
      action={
        canReadEntries ? (
          <Button
            type="link"
            size="small"
            onClick={onOpenBills}
            aria-label={t("view_bills")}
          >
            {t("view_bills_short")}
            <ChevronRight aria-hidden />
          </Button>
        ) : undefined
      }
    >
      {canReadBalance && <WalletBalance query={query} />}
    </SettingRow>
  );
}

function useIdentityDocuments(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: identityKey(userId),
    enabled,
    staleTime: 30_000,
    gcTime: 0,
    queryFn: () => api.users.identityDocuments(userId)
  });
}

function identityFiles(files: CertificationFile[]) {
  return files.filter(
    (file) => file.kind === "id_front" || file.kind === "id_back"
  );
}

function IdentityResourceRow({
  userId,
  onOpen
}: {
  userId: string;
  onOpen: () => void;
}) {
  const { t } = useUserTranslation();
  const query = useIdentityDocuments(userId, true);
  const count = query.data ? identityFiles(query.data).length : undefined;
  return (
    <SettingRow
      className="user-resource-row"
      title={
        <span className="user-resource-name">
          <FileBadge aria-hidden />
          {t("identity_title")}
        </span>
      }
      action={
        <Button
          type="link"
          size="small"
          onClick={onOpen}
          aria-label={t("view_identity")}
        >
          {t("view_identity_short")}
          <ChevronRight aria-hidden />
        </Button>
      }
    >
      {query.isError ? (
        <span className="user-resource-error">
          <Typography.Text type="danger">
            {t("identity_failed")}
          </Typography.Text>
          <Button
            type="text"
            size="small"
            icon={<RefreshCw />}
            aria-label={t("retry")}
            onClick={() => void query.refetch()}
          />
        </span>
      ) : query.isPending ? (
        t("identity_loading")
      ) : count ? (
        t("identity_count", { count })
      ) : (
        t("identity_none")
      )}
    </SettingRow>
  );
}

interface ResourceOwner {
  userId: string;
  userName?: string;
  avatar?: ReactNode;
}

const billsPageSize = 10;

function BillsModal({
  userId,
  userName,
  avatar,
  open,
  onClose,
  canReadBalance
}: ResourceOwner & {
  open: boolean;
  onClose: () => void;
  canReadBalance: boolean;
}) {
  const { t } = useUserTranslation();
  const wallet = useUserWallet(userId, open && canReadBalance);
  const [page, setPage] = useState(1);
  const [snapshot, setSnapshot] = useState<string>();
  const query = useQuery({
    queryKey: [
      "admin-users",
      "entries",
      userId,
      page,
      snapshot,
      canReadBalance
    ],
    enabled: open,
    queryFn: () =>
      api.users.entries(userId, { page, page_size: billsPageSize, snapshot }),
    // 翻页时只保留同一用户、余额权限和账单快照内的上一页。
    placeholderData: (previous, previousQuery) =>
      snapshot &&
      previous?.snapshot === snapshot &&
      previousQuery?.queryKey[2] === userId &&
      previousQuery.queryKey[5] === canReadBalance
        ? previous
        : undefined
  });
  useEffect(() => {
    if (!open) {
      setPage(1);
      setSnapshot(undefined);
    }
  }, [open, userId]);
  return (
    <AccountModal
      open={open}
      onCancel={onClose}
      title={t("bills_title")}
      footer={null}
      width={800}
      className="user-ledger-modal"
    >
      <AccountModalTarget
        name={userName || t("user")}
        avatar={avatar}
        status={
          canReadBalance && (
            <div className="user-ledger-balance">
              <span>{t("current_balance")}</span>
              <WalletBalance query={wallet} />
            </div>
          )
        }
      />
      {query.isError ? (
        <RetryAlert
          title={t("bills_failed")}
          showIcon
          retryLabel={t("retry")}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Table
          tableId="user-coin-bills"
          className={
            query.data && query.data.pagination.total > billsPageSize
              ? "user-ledger-paged"
              : undefined
          }
          toolbar={
            query.data && (
              <span className="user-ledger-summary">
                {t("ledger_summary", { count: query.data.pagination.total })}
              </span>
            )
          }
          locale={{ emptyText: <TableEmptyState message={t("bills_empty")} /> }}
          rowKey="id"
          size="middle"
          loading={query.isPending}
          refreshing={query.isPlaceholderData}
          dataSource={query.data?.items ?? []}
          scroll={{ x: "max-content" }}
          columns={[
            {
              title: t("time"),
              dataIndex: "created_at",
              render: (value: string) => dayjs(value).format("YYYY-MM-DD HH:mm")
            },
            {
              title: t("source"),
              dataIndex: "source_type",
              render: (value: string) => sourceLabel(value, t)
            },
            {
              title: t("delta"),
              dataIndex: "delta",
              align: "right",
              render: (value: string) => {
                const debit = value.startsWith("-");
                return (
                  <Typography.Text strong type={debit ? "danger" : "success"}>
                    <span className="sr-only">
                      {t(debit ? "debit" : "credit")}
                    </span>
                    <span aria-hidden="true">{debit ? "−" : "+"}</span>
                    <span>{debit ? value.slice(1) : value}</span>
                  </Typography.Text>
                );
              }
            },
            ...(canReadBalance
              ? [
                  {
                    title: t("balance"),
                    dataIndex: "balance_after",
                    align: "right" as const,
                    render: (value?: string) => value ?? "—"
                  }
                ]
              : [])
          ]}
          pagination={{
            current: page,
            pageSize: billsPageSize,
            total: query.data?.pagination.total ?? 0,
            showSizeChanger: false,
            onChange: (next) => {
              setSnapshot(query.data?.snapshot);
              setPage(next);
            }
          }}
        />
      )}
    </AccountModal>
  );
}

function IdentityPreviewModal({
  userId,
  userName,
  avatar,
  open,
  onClose
}: ResourceOwner & {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useUserTranslation();
  const query = useIdentityDocuments(userId, open);
  const [selectedId, setSelectedId] = useState<string>();
  const [images, setImages] = useState<
    Record<string, { url?: string; failed?: boolean }>
  >({});
  const imagesRef = useRef(images);
  const files = useMemo(() => identityFiles(query.data ?? []), [query.data]);
  useEffect(() => {
    if (!open) {
      setSelectedId(undefined);
      setImages((current) => {
        Object.values(current).forEach((image) => {
          if (image.url) URL.revokeObjectURL(image.url);
        });
        return {};
      });
      return;
    }
    const activeIds = new Set(files.map((file) => file.id));
    setImages((current) => {
      let changed = false;
      const next = { ...current };
      for (const [fileId, image] of Object.entries(current)) {
        if (activeIds.has(fileId)) continue;
        if (image.url) URL.revokeObjectURL(image.url);
        delete next[fileId];
        changed = true;
      }
      return changed ? next : current;
    });
    if (selectedId && activeIds.has(selectedId)) return;
    setSelectedId(files[0]?.id);
  }, [files, open, selectedId]);
  useEffect(() => {
    if (!open || !files.length) return;
    const pending = files.filter((file) => !images[file.id]);
    if (!pending.length) return;
    const controller = new AbortController();
    void Promise.all(
      pending.map(async (file) => {
        try {
          const blob = await api.users.identityFile(userId, file.id, {
            signal: controller.signal
          });
          return [file.id, blob] as const;
        } catch {
          return [file.id, null] as const;
        }
      })
    ).then((loaded) => {
      // 关闭或切换用户时，未完成批次不再创建原件的临时地址。
      if (controller.signal.aborted) return;
      const next = Object.fromEntries(
        loaded.map(([id, blob]) => [
          id,
          blob ? { url: URL.createObjectURL(blob) } : { failed: true }
        ])
      );
      setImages((current) => ({ ...current, ...next }));
    });
    return () => controller.abort();
  }, [files, images, open, userId]);
  useEffect(() => {
    imagesRef.current = images;
  }, [images]);
  useEffect(
    () => () => {
      Object.values(imagesRef.current).forEach((image) => {
        if (image.url) URL.revokeObjectURL(image.url);
      });
    },
    []
  );
  const selected = files.find((file) => file.id === selectedId) ?? files[0];
  const selectedImage = selected ? images[selected.id] : undefined;
  const labelFor = (file: CertificationFile) =>
    file.kind === "id_front" ? t("id_front") : t("id_back");
  const retry = (file: CertificationFile) => {
    setImages((current) => {
      const next = { ...current };
      delete next[file.id];
      return next;
    });
  };
  return (
    <AccountModal
      open={open}
      onCancel={onClose}
      title={t("identity_title")}
      footer={null}
      width={640}
      className="user-identity-modal"
    >
      <AccountModalTarget
        name={userName || t("user")}
        avatar={avatar}
        status={
          files.length > 1 ? (
            <Segmented
              variant="surface"
              className="user-identity-sides"
              aria-label={t("identity_title")}
              options={files.map((file) => {
                const url = images[file.id]?.url;
                return {
                  value: file.id,
                  label: (
                    <span className="user-identity-side">
                      <span className="user-identity-thumbnail">
                        {url ? (
                          <img src={url} alt="" />
                        ) : (
                          <FileBadge aria-hidden />
                        )}
                      </span>
                      {labelFor(file)}
                    </span>
                  )
                };
              })}
              value={selected?.id}
              onChange={setSelectedId}
            />
          ) : selected ? (
            <span className="user-identity-label">{labelFor(selected)}</span>
          ) : null
        }
      />
      {query.isError ? (
        <RetryAlert
          showIcon
          title={t("identity_failed")}
          retryLabel={t("retry")}
          onRetry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <Spin description={t("identity_loading")} />
      ) : !selected ? (
        <Empty description={t("identity_empty")} />
      ) : (
        <div className="user-identity-stage">
          {selectedImage?.url ? (
            <Image
              key={selected.id}
              src={selectedImage.url}
              alt={labelFor(selected)}
              aria-label={t("enlarge_identity", { side: labelFor(selected) })}
              preview={{ cover: false }}
              onError={() => {
                if (selectedImage.url) URL.revokeObjectURL(selectedImage.url);
                setImages((current) => ({
                  ...current,
                  [selected.id]: { failed: true }
                }));
              }}
            />
          ) : selectedImage?.failed ? (
            <RetryAlert
              title={t("identity_failed")}
              retryLabel={t("reload_image")}
              onRetry={() => retry(selected)}
            />
          ) : (
            <Spin description={t("identity_loading")} />
          )}
        </div>
      )}
    </AccountModal>
  );
}

export function UserResources(owner: ResourceOwner) {
  const { userId } = owner;
  const { t } = useUserTranslation();
  const titleId = useId();
  const canReadBalance = usePermission("users.read_coin_balance");
  const canReadEntries = usePermission("users.read_coin_entries");
  const canReadIdentity = usePermission("users.read_identity");
  const [billsOpen, setBillsOpen] = useState(false);
  const [identityOpen, setIdentityOpen] = useState(false);
  if (!canReadBalance && !canReadEntries && !canReadIdentity) return null;
  return (
    <Card
      size="small"
      role="region"
      aria-labelledby={titleId}
      title={<h2 id={titleId}>{t("resource_title")}</h2>}
    >
      {(canReadBalance || canReadEntries) && (
        <WalletResourceRow
          userId={userId}
          canReadBalance={canReadBalance}
          canReadEntries={canReadEntries}
          onOpenBills={() => setBillsOpen(true)}
        />
      )}
      {canReadIdentity && (
        <IdentityResourceRow
          userId={userId}
          onOpen={() => setIdentityOpen(true)}
        />
      )}
      {canReadEntries && (
        <BillsModal
          {...owner}
          open={billsOpen}
          onClose={() => setBillsOpen(false)}
          canReadBalance={canReadBalance}
        />
      )}
      {canReadIdentity && (
        <IdentityPreviewModal
          {...owner}
          open={identityOpen}
          onClose={() => setIdentityOpen(false)}
        />
      )}
    </Card>
  );
}

export function UserRegistrationRegion({ userId }: { userId: string }) {
  const { t } = useUserTranslation();
  const query = useQuery({
    queryKey: ["admin-users", "registration-region", userId],
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => api.users.registrationRegion(userId, { signal })
  });
  if (query.isError)
    return query.error instanceof HttpError && query.error.status === 403 ? (
      <span>{t("no_permission")}</span>
    ) : (
      <span className="user-region-error">
        {t("resource_failed")}{" "}
        <Button size="small" onClick={() => void query.refetch()}>
          {t("retry")}
        </Button>
      </span>
    );
  if (query.isPending) return <Spin size="small" />;
  return query.data.status === "resolved"
    ? query.data.city
    : query.data.status === "not_recorded"
      ? t("not_recorded")
      : t("unknown");
}
