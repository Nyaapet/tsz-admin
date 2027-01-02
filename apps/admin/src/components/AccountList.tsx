import { useEffect, useState, type ReactNode } from "react";
import { Ban, RotateCwIcon } from "lucide-react";
import { Avatar, Button, Flex, PageHeader } from "@nyaapet/ui/admin/display";
import { Segmented } from "@nyaapet/ui/admin/forms";
import { Tooltip } from "@nyaapet/ui/admin/overlays";
import "./AccountList.css";

export function useCompactAccountTable(breakpoint = 1210) {
  const [compactTable, setCompactTable] = useState(
    () => typeof window !== "undefined" && window.innerWidth <= breakpoint
  );
  useEffect(() => {
    const update = () => setCompactTable(window.innerWidth <= breakpoint);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [breakpoint]);

  return compactTable;
}

export function AccountListPage({
  title,
  meta,
  refreshLabel,
  refreshing,
  onRefresh,
  actions,
  children
}: {
  title: string;
  meta?: ReactNode;
  refreshLabel: string;
  refreshing: boolean;
  onRefresh: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Flex vertical className="admin-list-page account-list-page">
      <PageHeader
        className="account-list-header"
        title={title}
        actions={
          <>
            <Button
              icon={<RotateCwIcon />}
              loading={refreshing}
              onClick={onRefresh}
            >
              {refreshLabel}
            </Button>
            {actions}
          </>
        }
      >
        {meta}
      </PageHeader>
      {children}
    </Flex>
  );
}

export function AccountListToolbar<T extends string>({
  label,
  options,
  value,
  onChange,
  total
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  total: ReactNode;
}) {
  return (
    <div className="account-list-toolbar">
      <Segmented<T>
        variant="surface"
        aria-label={label}
        options={options}
        value={value}
        onChange={onChange}
      />
      <span className="account-list-total">{total}</span>
    </div>
  );
}

export function AccountAvatar({ name, src }: { name: string; src?: string }) {
  return (
    <Avatar aria-hidden="true" src={src} size="middle">
      {[...name.trim()][0] ?? "?"}
    </Avatar>
  );
}

export function DisabledAccountAvatar({ label }: { label: string }) {
  return (
    <Tooltip title={label} placement="left">
      <span
        className="account-avatar account-avatar-disabled"
        role="img"
        aria-label={label}
      >
        <Avatar aria-hidden="true" icon={<Ban />} />
      </span>
    </Tooltip>
  );
}

export function AccountIdentity({
  name,
  avatar,
  onOpen,
  children
}: {
  name: string;
  avatar?: ReactNode;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="account-list-identity">
      {avatar ?? <AccountAvatar name={name} />}
      <div className="account-list-identity-copy">
        {onOpen ? (
          <Button
            type="link"
            title={name}
            className="account-list-name"
            onClick={onOpen}
          >
            {name}
          </Button>
        ) : (
          <span title={name} className="account-list-name">
            {name}
          </span>
        )}
        {children}
      </div>
    </div>
  );
}
