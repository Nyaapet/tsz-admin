import { useLayoutEffect, useRef } from "react";
import type { AdminProfile } from "@tsz/types";
import { AdminLoginForm } from "./AdminLoginForm";

export function AdminReauthentication({ profile }: { profile: AdminProfile }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="admin-login__reauthentication"
      aria-labelledby="admin-login-heading"
      onCancel={(event) => event.preventDefault()}
    >
      <AdminLoginForm reauthenticateAs={profile} />
    </dialog>
  );
}
