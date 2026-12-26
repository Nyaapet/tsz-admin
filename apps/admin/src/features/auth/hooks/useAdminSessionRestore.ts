import { useSessionRecovery } from "@tsz/shared/auth";
import { authRuntime } from "@/lib/auth";
import { env } from "@/lib/env";

export function useAdminSessionRestore() {
  const restore =
    import.meta.env.DEV && env.ADMIN_PERMISSION_MOCK
      ? async () => undefined
      : authRuntime.restoreSession;
  return useSessionRecovery(restore, authRuntime.store.getState);
}
