import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@nyaapet/ui/admin/overlays";
import { Catalog } from "./Catalog";
createRoot(document.getElementById("catalog")!).render(
  <StrictMode>
    <App>
      <Catalog />
    </App>
  </StrictMode>
);
