import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronDownIcon,
  CircleAlertIcon,
  LoaderCircleIcon,
  WifiOffIcon
} from "lucide-react";
import { Popover } from "@tsz/ui/admin/overlays";
import { useAdminTranslation } from "@/i18n";
import { useDashboardTheme } from "@/features/dashboard/useDashboardTheme";
import type { CSSProperties } from "react";
import { Button as UIAction, Theme } from "@nyaapet/ui";
import "@nyaapet/ui/styles.css";

import "./admin-connection-status.css";

function subscribeNetwork(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
const isOnline = () => navigator.onLine;

const adminUiStyle = {
  "--ny-fill": "var(--ui-color-primary)",
  "--ny-ink": "var(--ui-color-primary-ink)",
  "--ny-text": "var(--ui-color-text)",
  "--ny-muted": "var(--ui-color-text-secondary)",
  "--ny-surface": "var(--ui-color-bg-container)",
  "--ny-border": "var(--ui-color-border)"
} as CSSProperties;

export function AdminConnectionStatus({
  connectionError,
  refreshUnconfirmed,
  retrying,
  onRetry
}: {
  connectionError: boolean;
  refreshUnconfirmed: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { t } = useAdminTranslation();
  const { theme } = useDashboardTheme(true);
  const online = useSyncExternalStore(subscribeNetwork, isOnline);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const state = refreshUnconfirmed
    ? "sign_in"
    : retrying
      ? "connecting"
      : !online
        ? "offline"
        : connectionError
          ? "unavailable"
          : "connected";
  useEffect(() => {
    if (state === "connected") setOpen(false);
  }, [state]);
  if (state === "connected") return null;

  const Icon =
    state === "connecting"
      ? LoaderCircleIcon
      : state === "offline"
        ? WifiOffIcon
        : CircleAlertIcon;

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next && contentRef.current?.contains(document.activeElement))
      triggerRef.current?.focus({ preventScroll: true });
  };

  return (
    <Theme mode={theme ?? "system"} style={adminUiStyle}>
      <Popover
        trigger="click"
        placement="bottomRight"
        open={open}
        onOpenChange={changeOpen}
        getPopupContainer={(trigger) =>
          trigger.closest<HTMLElement>(".ny-theme") ??
          trigger.ownerDocument.body
        }
        fresh
        zIndex={110}
        classNames={{ container: "admin-connection__popover" }}
        content={
          <div ref={contentRef}>
            <h2 className="admin-connection__title">
              {t(`connection_${state}_title`)}
            </h2>
            <p className="admin-connection__description">
              {t(`connection_${state}_help`)}
            </p>
            <UIAction
              variant="primary"
              loading={retrying}
              className="w-full"
              onClick={() => {
                if (refreshUnconfirmed) window.location.assign("/login");
                else {
                  triggerRef.current?.focus({ preventScroll: true });
                  onRetry();
                }
              }}
            >
              {t(refreshUnconfirmed ? "recovery_sign_in" : "recovery_retry")}
            </UIAction>
          </div>
        }
      >
        <UIAction
          ref={triggerRef}
          variant="ghost"
          className="admin-connection__trigger"
          data-state={state}
          aria-label={t(`connection_${state}`)}
        >
          <Icon
            size={16}
            aria-hidden="true"
            className={
              state === "connecting" ? "admin-connection__spinner" : undefined
            }
          />
          <span role="status" aria-live="polite" aria-atomic="true">
            {t(`connection_${state}`)}
          </span>
          <ChevronDownIcon size={12} aria-hidden="true" />
        </UIAction>
      </Popover>
    </Theme>
  );
}
