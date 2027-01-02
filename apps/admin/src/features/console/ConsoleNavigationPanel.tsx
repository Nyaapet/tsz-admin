import { useAdminTranslation } from "@/i18n";
import { ADMIN_PAGE_ROUTES } from "@/lib/adminPageRoutes";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@nyaapet/ui/admin/display";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  LayoutGridIcon,
  XIcon
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

export interface ConsoleNavigationItem {
  key: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  children?: ConsoleNavigationItem[];
}

export function ConsoleNavigationPanel({
  items,
  selectedKey,
  onNavigate
}: {
  items: ConsoleNavigationItem[];
  selectedKey: string;
  onNavigate?: () => void;
}) {
  const { t } = useAdminTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [groupKey, setGroupKey] = useState<string>();
  const currentGroup = items.find((item) =>
    item.children?.some((child) => child.key === selectedKey)
  );
  const activeGroup =
    items.find((item) => item.key === groupKey && item.children) ??
    currentGroup ??
    items.find((item) => item.children);
  const currentLabel =
    currentGroup?.label ??
    items.find((item) => item.key === selectedKey)?.label ??
    (pathname === `/${ADMIN_PAGE_ROUTES.profileSettings.path}`
      ? t("account_settings")
      : undefined);

  useEffect(() => setOpen(false), [pathname]);

  const navigate = () => {
    setOpen(false);
    onNavigate?.();
  };

  return (
    <Dialog.Root
      modal={false}
      open={open}
      onOpenChange={(next) => {
        if (next) setGroupKey(undefined);
        setOpen(next);
      }}
    >
      <div className="console-navigation-anchor">
        <Dialog.Trigger asChild>
          <Button
            type="text"
            className="console-navigation-trigger"
            aria-label={
              currentLabel
                ? `${t("nav_menu")} · ${currentLabel}`
                : t("nav_menu")
            }
          >
            <LayoutGridIcon size={16} aria-hidden="true" />
            <span>{currentLabel ?? t("nav_menu")}</span>
            <ChevronDownIcon size={14} aria-hidden="true" />
          </Button>
        </Dialog.Trigger>
        <Dialog.Content
          className="console-menu-panel console-navigation-panel"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            const panel = event.target as HTMLElement;
            const category = panel.querySelector<HTMLElement>(
              '[aria-pressed="true"]'
            );
            const target =
              panel.querySelector<HTMLElement>('[aria-current="page"]') ??
              category;
            if (target) {
              event.preventDefault();
              target.focus();
              // 两列独立滚动，右侧当前页获得焦点时也要露出左侧所属分类。
              if (currentGroup)
                category?.scrollIntoView?.({ block: "nearest" });
            }
          }}
        >
          <div className="console-navigation-heading">
            <Dialog.Title>{t("nav_menu")}</Dialog.Title>
            <kbd aria-hidden="true">Esc</kbd>
            <Dialog.Close asChild>
              <Button
                type="text"
                className="console-navigation-close"
                aria-label={t("nav_close")}
              >
                <XIcon size={16} aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="console-navigation-browser">
            <nav
              className="console-navigation-categories"
              aria-label={t("nav_categories")}
            >
              {items.map((item) =>
                item.children ? (
                  <button
                    type="button"
                    key={item.key}
                    className="console-navigation-category"
                    aria-pressed={item.key === activeGroup?.key}
                    onClick={() => setGroupKey(item.key)}
                  >
                    <span
                      className="console-navigation-icon"
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                    <ChevronRightIcon
                      className="console-navigation-category-arrow"
                      size={13}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <Link
                    key={item.key}
                    to={item.key}
                    className="console-navigation-category"
                    aria-current={item.key === selectedKey ? "page" : undefined}
                    onClick={navigate}
                  >
                    <span
                      className="console-navigation-icon"
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </Link>
                )
              )}
            </nav>
            {activeGroup && (
              <nav
                key={activeGroup.key}
                className="console-navigation-destinations"
                aria-label={activeGroup.label}
              >
                {activeGroup.children?.map((item) =>
                  item.disabled ? (
                    <Button
                      type="text"
                      key={item.key}
                      className="console-navigation-destination"
                      disabled
                    >
                      <span>{item.label}</span>
                      <span className="console-navigation-unavailable">
                        {t("nav_unavailable")}
                      </span>
                    </Button>
                  ) : (
                    <Link
                      key={item.key}
                      to={item.key}
                      className="console-navigation-destination"
                      aria-current={
                        item.key === selectedKey ? "page" : undefined
                      }
                      onClick={navigate}
                    >
                      <span>{item.label}</span>
                      {item.key === selectedKey && (
                        <CheckIcon size={16} aria-hidden="true" />
                      )}
                    </Link>
                  )
                )}
              </nav>
            )}
          </div>
        </Dialog.Content>
      </div>
    </Dialog.Root>
  );
}
