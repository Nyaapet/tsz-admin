import { useLayoutEffect, useRef } from "react";
import type { AdminProfile } from "@tsz/types";
import dialogPolyfill from "dialog-polyfill";
import { AdminLoginForm } from "./AdminLoginForm";

export function AdminReauthentication({ profile }: { profile: AdminProfile }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal !== "function") {
      element.setAttribute("data-dialog-polyfill", "");
      dialogPolyfill.registerDialog(element);
    }
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      className="admin-login__reauthentication"
      aria-labelledby="admin-login-heading"
      onCancel={(event) => event.preventDefault()}
    >
      <AdminLoginForm reauthenticateAs={profile} />
    </dialog>
  );
}
