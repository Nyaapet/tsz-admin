import { useEffect, useState, type ReactNode } from "react";
import { Button, Card } from "@tsz/ui/admin/display";
import { Drawer } from "@tsz/ui/admin/overlays";
import { X } from "lucide-react";
import { useStudioT } from "./messages";

function size() {
  return window.innerWidth < 960
    ? "narrow"
    : window.innerWidth < 1250
      ? "medium"
      : "wide";
}
export function useStudioLayout() {
  const [width, resize] = useState(size);
  const [rail, setRail] = useState(() => size() !== "narrow");
  const [drawer, setDrawer] = useState(false);
  const [panel, setPanelState] = useState(false);
  useEffect(() => {
    let previous = size();
    const measure = () => {
      const next = size();
      if (previous !== "narrow" && next === "narrow") setPanelState(false);
      previous = next;
      resize(next);
      if (next !== "narrow") setDrawer(false);
    };
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const narrow = width === "narrow";
  const side = narrow ? drawer : rail && (!panel || width === "wide");
  function setPanel(open: boolean) {
    setDrawer(false);
    setPanelState(open);
  }
  function setSide(open: boolean) {
    if (open && width !== "wide") setPanelState(false);
    if (narrow) setDrawer(open);
    else setRail(open);
  }
  return { side, setSide, panel, setPanel, narrow };
}

export function StudioPane({
  kind,
  visible,
  overlay,
  close,
  children
}: {
  kind: "nav" | "panel";
  visible: boolean;
  overlay: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const t = useStudioT();
  const name = kind === "nav" ? t("history") : t("panel");
  const body = (
    <Card
      className={"studio-" + kind}
      role={kind === "nav" ? "navigation" : "region"}
      aria-label={name}
    >
      {children}
    </Card>
  );
  if (overlay)
    return (
      <Drawer
        open={visible}
        title={kind === "nav" ? t("workspace") : name}
        placement={kind === "nav" ? "left" : "right"}
        size={
          kind === "nav"
            ? "min(340px, calc(100vw - 32px))"
            : "min(480px, calc(100vw - 32px))"
        }
        rootClassName="studio-drawer"
        destroyOnHidden
        onClose={close}
      >
        {body}
      </Drawer>
    );
  if (!visible) return null;
  return (
    <aside className={"studio-aside studio-aside-" + kind}>
      {kind === "panel" && (
        <div className="studio-pane-heading">
          <h2>{name}</h2>
          <Button
            type="text"
            icon={<X />}
            title={t("close")}
            aria-label={t("close")}
            onClick={close}
          />
        </div>
      )}
      {body}
    </aside>
  );
}
