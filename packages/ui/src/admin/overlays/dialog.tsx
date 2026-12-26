import RcDialog, { type DialogProps } from "@rc-component/dialog";
import { useInterfaceTranslation } from "@tsz/shared/i18n/react";
import { X } from "lucide-react";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ComponentType,
  type CSSProperties,
  type ReactNode
} from "react";
import { Button } from "../display";
import "./overlays.css";

export const OverlayLayer = createContext(990);
type ActionButtonProps = ComponentProps<typeof Button>;
type ModalFooter =
  | ReactNode
  | ((
      buttons: ReactNode,
      actions: { OkBtn: ComponentType; CancelBtn: ComponentType }
    ) => ReactNode);
type Mask = boolean | { closable?: boolean };
export interface ModalProps extends Omit<
  DialogProps,
  "visible" | "mask" | "footer" | "onClose"
> {
  open?: boolean;
  onCancel?: DialogProps["onClose"];
  onOk?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  okText?: ReactNode;
  cancelText?: ReactNode;
  okButtonProps?: ActionButtonProps;
  cancelButtonProps?: ActionButtonProps;
  confirmLoading?: boolean;
  centered?: boolean;
  mask?: Mask;
  footer?: ModalFooter;
  /** 异步打开后直接卸载时返回最初的触发器。深链无触发器时传 null。 */
  unmountFocusTarget?: HTMLElement | null;
}

const FooterActions = createContext<{
  ok: ActionButtonProps;
  cancel: ActionButtonProps;
} | null>(null);
function OkBtn() {
  const actions = useContext(FooterActions)!;
  return <Button {...actions.ok} />;
}
function CancelBtn() {
  const actions = useContext(FooterActions)!;
  return <Button {...actions.cancel} />;
}

/** 仅供提交期间需要锁定所有退出方式的确认框使用。 */
export function pendingModalProps(pending: boolean) {
  return {
    confirmLoading: pending,
    cancelButtonProps: { disabled: pending },
    closable: !pending,
    mask: { closable: !pending },
    keyboard: !pending
  } satisfies ModalProps;
}

// 直接卸载的弹层不会走 rc-dialog 的关闭动画和回焦逻辑。
// 等本次 React 提交移除弹层后再检查，避免抢走业务指定或上层弹窗的焦点。
function useUnmountFocus(
  open: boolean | undefined,
  enabled: boolean,
  target?: HTMLElement | null
) {
  useLayoutEffect(() => {
    if (!open || !enabled) return;
    const trigger = target === undefined ? document.activeElement : target;
    if (!(trigger instanceof HTMLElement) || trigger === document.body) return;
    return () => {
      queueMicrotask(() => {
        if (trigger.isConnected && document.activeElement === document.body) {
          trigger.focus({ preventScroll: true });
        }
      });
    };
  }, [open, enabled, target]);
}

export function Modal({
  open,
  onCancel,
  onOk,
  okText,
  cancelText,
  okButtonProps,
  cancelButtonProps,
  confirmLoading,
  centered,
  mask = true,
  maskClosable,
  closable = true,
  footer,
  children,
  width = 520,
  wrapClassName,
  unmountFocusTarget,
  zIndex,
  ...props
}: ModalProps) {
  const { t } = useInterfaceTranslation();
  useUnmountFocus(
    open,
    !!mask && props.focusTriggerAfterClose !== false,
    unmountFocusTarget
  );
  const parent = useContext(OverlayLayer);
  const layer = zIndex ?? parent + 10;
  const actions = {
    ok: {
      type: "primary" as const,
      loading: confirmLoading,
      onClick: onOk,
      children: okText === undefined ? t("actions.confirm") : okText,
      ...okButtonProps
    },
    cancel: {
      onClick: onCancel,
      children: cancelText === undefined ? t("actions.cancel") : cancelText,
      ...cancelButtonProps
    }
  };
  const buttons = (
    <>
      <CancelBtn />
      <OkBtn />
    </>
  );
  const resolvedFooter =
    typeof footer === "function"
      ? footer(buttons, { OkBtn, CancelBtn })
      : footer === undefined
        ? buttons
        : footer;
  return (
    <OverlayLayer.Provider value={layer}>
      <RcDialog
        {...props}
        prefixCls="ui-modal"
        width={width}
        zIndex={layer}
        visible={open}
        onClose={onCancel}
        mask={!!mask}
        maskClosable={
          maskClosable ??
          (typeof mask === "object" ? mask.closable !== false : true)
        }
        closable={
          closable === false
            ? false
            : {
                "aria-label": t("actions.close"),
                closeIcon: <X size={16} aria-hidden="true" />,
                ...(typeof closable === "object" ? closable : {})
              }
        }
        closeIcon={<X size={16} aria-hidden="true" />}
        wrapClassName={[wrapClassName, centered && "ui-modal-centered"]
          .filter(Boolean)
          .join(" ")}
        footer={
          resolvedFooter && (
            <FooterActions.Provider value={actions}>
              {resolvedFooter}
            </FooterActions.Provider>
          )
        }
      >
        {children}
      </RcDialog>
    </OverlayLayer.Provider>
  );
}

type DrawerSlot =
  | "root"
  | "body"
  | "header"
  | "footer"
  | "mask"
  | "wrapper"
  | "section"
  | "title"
  | "close"
  | "extra";
export interface DrawerProps {
  open?: boolean;
  onClose?: DialogProps["onClose"];
  afterOpenChange?: (open: boolean) => void;
  placement?: "left" | "right" | "bottom" | "top";
  size?: number | string;
  /** 左右抽屉默认随内容增高。需要内部独立滚动的工作区可占满可用高度。 */
  fillHeight?: boolean;
  destroyOnHidden?: boolean;
  closable?: DialogProps["closable"];
  /** 用文字替代关闭图标，回调仍是 onClose，不隐式提交表单。 */
  closeText?: string;
  mask?: Mask;
  title?: ReactNode;
  titleNote?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  extra?: ReactNode;
  rootClassName?: string;
  className?: string;
  style?: CSSProperties;
  styles?: Partial<Record<DrawerSlot, CSSProperties>>;
  classNames?: Partial<Record<DrawerSlot, string>>;
  "aria-label"?: string;
}
export function Drawer({
  open,
  onClose,
  afterOpenChange,
  placement = "right",
  size = 480,
  fillHeight = false,
  destroyOnHidden,
  closable = true,
  closeText,
  mask = true,
  title,
  titleNote,
  children,
  footer,
  extra,
  rootClassName,
  className,
  style,
  styles,
  classNames,
  "aria-label": label
}: DrawerProps) {
  const { t } = useInterfaceTranslation();
  useUnmountFocus(open, !!mask);
  const layer = useContext(OverlayLayer) + 10;
  // Drawer 的表单可在关闭时保留挂载，但撤权或清除选择时仍须更新隐藏内容。
  const wasOpen = useRef(false);
  if (open) wasOpen.current = true;
  const extent = size === "large" ? 800 : size === "default" ? 480 : size;
  const horizontal = placement === "right" || placement === "left";
  const heading = title ?? label;
  return (
    <OverlayLayer.Provider value={layer}>
      <RcDialog
        visible={open}
        onClose={onClose}
        afterOpenChange={afterOpenChange}
        prefixCls="ui-drawer"
        zIndex={layer}
        mask={!!mask}
        maskClosable={
          typeof mask === "object" ? mask.closable !== false : !!mask
        }
        scrollLock={!!mask}
        focusTrap={!!mask}
        closable={
          closable === false
            ? false
            : {
                "aria-label": closeText || t("actions.close"),
                closeIcon: closeText || <X size={16} aria-hidden="true" />,
                ...(typeof closable === "object" ? closable : {})
              }
        }
        rootClassName={[
          "ui-drawer-" + placement,
          horizontal && fillHeight && "ui-drawer-fill",
          !mask && "ui-drawer-nonmodal",
          rootClassName,
          classNames?.root
        ]
          .filter(Boolean)
          .join(" ")}
        className={["ui-drawer-content-wrapper", className, classNames?.wrapper]
          .filter(Boolean)
          .join(" ")}
        style={{ ...styles?.wrapper, ...style }}
        width={horizontal ? extent : "100%"}
        height={horizontal ? undefined : extent}
        forceRender={!destroyOnHidden && wasOpen.current}
        destroyOnHidden={destroyOnHidden}
        rootStyle={styles?.root}
        classNames={{
          ...classNames,
          close: [closeText && "ui-drawer-close-text", classNames?.close]
            .filter(Boolean)
            .join(" "),
          container: classNames?.section,
          wrapper: undefined
        }}
        styles={{ ...styles, wrapper: undefined, container: styles?.section }}
        title={
          <>
            <div className="ui-drawer-heading">
              <div
                className="ui-drawer-heading-main"
                title={typeof heading === "string" ? heading : undefined}
              >
                {heading}
              </div>
              {titleNote != null && (
                <span className="ui-drawer-title-note">{titleNote}</span>
              )}
            </div>
            {extra && (
              <div
                className={"ui-drawer-extra " + (classNames?.extra ?? "")}
                style={styles?.extra}
              >
                {extra}
              </div>
            )}
          </>
        }
        footer={footer}
      >
        {children}
      </RcDialog>
    </OverlayLayer.Provider>
  );
}
