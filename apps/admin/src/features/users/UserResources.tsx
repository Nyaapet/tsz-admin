import { useUserTranslation } from "./i18n";
import { AdminTable as Table } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Empty,
  Image,
  Spin,
  Typography
} from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Coins,
  FileBadge,
  RefreshCw
} from "lucide-react";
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

function WalletResourceCard({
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
    <article className="user-resource-card user-resource-card-wallet">
      <div className="user-resource-card-icon" aria-hidden="true">
        <Coins size={18} />
      </div>
      <div className="user-resource-card-body">
        <div className="user-resource-card-heading">
          <div className="user-resource-card-heading-copy">
            <h3>{t("wallet_title")}</h3>
            <p>{t("wallet_description")}</p>
          </div>
          {!canReadBalance ? null : query.isPending ? (
            <Spin size="small" />
          ) : query.isError ? (
            <Button
              type="text"
              size="small"
              icon={<RefreshCw size={14} />}
              aria-label={t("retry")}
              onClick={() => void query.refetch()}
            />
          ) : canReadBalance && query.data ? (
            <div className="user-resource-card-balance">
              <strong>
                {t(
                  query.data.balance === "1"
                    ? "coin_balance_one"
                    : "coin_balance_other",
                  { balance: query.data.balance }
                )}
              </strong>
            </div>
          ) : null}
        </div>
        {query.isError && (
          <Typography.Text type="danger" className="user-resource-card-error">
            {t("balance_failed")}
          </Typography.Text>
        )}
        {canReadEntries && (
          <div className="user-resource-card-footer">
            <Button
              type="link"
              size="small"
              onClick={onOpenBills}
              aria-label={t("view_bills")}
            >
              {t("view_bills_short")}{" "}
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </article>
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

function IdentityResourceCard({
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
    <article className="user-resource-card user-resource-card-identity">
      <div className="user-resource-card-icon" aria-hidden="true">
        <FileBadge size={18} />
      </div>
      <div className="user-resource-card-body">
        <div className="user-resource-card-heading">
          <div>
            <h3>{t("identity_title")}</h3>
            <p className="user-resource-card-status">
              {query.isPending
                ? t("identity_loading")
                : query.isError
                  ? t("identity_failed")
                  : count
                    ? t("identity_count", { count })
                    : t("identity_none")}
            </p>
          </div>
          {query.isError && (
            <Button
              type="text"
              size="small"
              icon={<RefreshCw size={14} />}
              aria-label={t("retry")}
              onClick={() => void query.refetch()}
            />
          )}
        </div>
        <div className="user-resource-card-footer">
          <Button
            type="link"
            size="small"
            onClick={onOpen}
            aria-label={t("view_identity")}
          >
            {t("view_identity_short")}{" "}
            <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </article>
  );
}

function BillsModal({
  userId,
  open,
  onClose,
  canReadBalance
}: {
  userId: string;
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
    queryFn: () => api.users.entries(userId, { page, page_size: 10, snapshot })
  });
  useEffect(() => {
    if (!open) {
      setPage(1);
      setSnapshot(undefined);
    }
  }, [open, userId]);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={t("bills_title")}
      footer={null}
      width={720}
      wrapClassName="user-ledger-modal"
      centered
    >
      <div className="user-ledger-summary">
        <div>
          <span>{t("current_balance")}</span>
          <strong>
            {wallet.isPending ? "…" : (wallet.data?.balance ?? "-")}
            <small>{t("coin_unit")}</small>
          </strong>
        </div>
        <span>
          {t("ledger_summary", { count: query.data?.pagination.total ?? 0 })}
        </span>
      </div>
      {query.isError ? (
        <Alert
          type="error"
          title={t("bills_failed")}
          action={
            <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
          }
        />
      ) : (
        <Table
          tableId="user-coin-bills"
          locale={{ emptyText: <TableEmptyState message={t("bills_empty")} /> }}
          rowKey="id"
          size="small"
          loading={query.isPending}
          dataSource={query.data?.items ?? []}
          columns={[
            {
              title: t("time"),
              dataIndex: "created_at",
              render: (value: string) => dayjs(value).format("YYYY-MM-DD HH:mm")
            },
            {
              title: t("delta"),
              dataIndex: "delta",
              render: (value: string) => (
                <span
                  className={
                    value.startsWith("-")
                      ? "user-ledger-negative"
                      : "user-ledger-positive"
                  }
                >
                  {value.startsWith("-") ? (
                    <ArrowDownLeft size={14} />
                  ) : (
                    <ArrowUpRight size={14} />
                  )}
                  <span aria-hidden="true">
                    {value.startsWith("-") ? "−" : "+"}
                  </span>
                  <span>{value.startsWith("-") ? value.slice(1) : value}</span>
                </span>
              )
            },
            ...(canReadBalance
              ? [{ title: t("balance"), dataIndex: "balance_after" }]
              : []),
            {
              title: t("source"),
              dataIndex: "source_type",
              render: (value: string) => sourceLabel(value, t)
            }
          ]}
          pagination={{
            current: page,
            pageSize: 10,
            total: query.data?.pagination.total ?? 0,
            showSizeChanger: false,
            onChange: (next) => {
              setSnapshot(query.data?.snapshot);
              setPage(next);
            }
          }}
        />
      )}
    </Modal>
  );
}

function IdentityPreviewModal({
  userId,
  userName,
  open,
  onClose
}: {
  userId: string;
  userName?: string;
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
  const [retryNonce, setRetryNonce] = useState(0);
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
          return [file.id, { url: URL.createObjectURL(blob) }] as const;
        } catch {
          if (controller.signal.aborted) return [file.id, {}] as const;
          return [file.id, { failed: true }] as const;
        }
      })
    ).then((loaded) => {
      if (!controller.signal.aborted)
        setImages((current) => ({ ...current, ...Object.fromEntries(loaded) }));
    });
    return () => controller.abort();
  }, [files, images, open, retryNonce, userId]);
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
      if (next[file.id]?.url) URL.revokeObjectURL(next[file.id]!.url!);
      delete next[file.id];
      return next;
    });
    setRetryNonce((value) => value + 1);
  };
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={`${t("identity_title")} · ${userName ?? ""}`.trim()}
      footer={null}
      width={760}
      wrapClassName="user-identity-modal"
      centered
    >
      {query.isError ? (
        <Alert
          type="error"
          title={t("identity_failed")}
          action={
            <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
          }
        />
      ) : query.isPending ? (
        <Spin description={t("identity_loading")} />
      ) : !files.length ? (
        <Empty description={t("identity_empty")} />
      ) : (
        <div className="user-identity-preview">
          <div className="user-identity-stage">
            <div className="user-identity-stage-topline">
              <span>{selected ? labelFor(selected) : t("identity_title")}</span>
              <span>{t("identity_subtitle")}</span>
            </div>
            <div className="user-identity-image-stage">
              {selectedImage?.url ? (
                <Image
                  src={selectedImage.url}
                  alt={labelFor(selected!)}
                  preview
                />
              ) : selectedImage?.failed ? (
                <div className="user-identity-image-failed">
                  <Typography.Text type="danger">
                    {t("resource_failed")}
                  </Typography.Text>
                  <Button size="small" onClick={() => retry(selected!)}>
                    {t("reload_image")}
                  </Button>
                </div>
              ) : (
                <Spin description={t("identity_loading")} />
              )}
            </div>
            <p className="user-identity-note">{t("identity_preview_note")}</p>
          </div>
          <div
            className="user-identity-thumbnails"
            role="list"
            aria-label={t("identity_title")}
          >
            {files.map((file) =>
              (() => {
                const image = images[file.id];
                return (
                  <button
                    key={file.id}
                    type="button"
                    role="listitem"
                    className={file.id === selected?.id ? "is-selected" : ""}
                    onClick={() => setSelectedId(file.id)}
                    aria-label={labelFor(file)}
                    aria-pressed={file.id === selected?.id}
                  >
                    {image?.url ? (
                      <img src={image.url} alt="" />
                    ) : (
                      <span>{file.kind === "id_front" ? "正" : "背"}</span>
                    )}
                    <small>{labelFor(file)}</small>
                  </button>
                );
              })()
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function UserResources({
  userId,
  userName
}: {
  userId: string;
  userName?: string;
}) {
  const { t } = useUserTranslation();
  const canReadBalance = usePermission("users.read_coin_balance");
  const canReadEntries = usePermission("users.read_coin_entries");
  const canReadIdentity = usePermission("users.read_identity");
  const [billsOpen, setBillsOpen] = useState(false);
  const [identityOpen, setIdentityOpen] = useState(false);
  if (!canReadBalance && !canReadEntries && !canReadIdentity) return null;
  return (
    <section className="user-resources" aria-labelledby="user-resources-title">
      <div className="user-resources-heading">
        <div>
          <h2 id="user-resources-title">{t("resource_title")}</h2>
          <p>{t("resource_subtitle")}</p>
        </div>
      </div>
      <div className="user-resource-grid">
        {(canReadBalance || canReadEntries) && (
          <WalletResourceCard
            userId={userId}
            canReadBalance={canReadBalance}
            canReadEntries={canReadEntries}
            onOpenBills={() => setBillsOpen(true)}
          />
        )}
        {canReadIdentity && (
          <IdentityResourceCard
            userId={userId}
            onOpen={() => setIdentityOpen(true)}
          />
        )}
      </div>
      {canReadEntries && (
        <BillsModal
          userId={userId}
          open={billsOpen}
          onClose={() => setBillsOpen(false)}
          canReadBalance={canReadBalance}
        />
      )}
      {canReadIdentity && (
        <IdentityPreviewModal
          userId={userId}
          userName={userName}
          open={identityOpen}
          onClose={() => setIdentityOpen(false)}
        />
      )}
    </section>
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
