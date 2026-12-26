import { useSessionRecovery } from "@tsz/shared/auth";
import { authRuntime, isAdminMockMode } from "@/lib/auth";
import { env } from "@/lib/env";

const mockRestoreSession = async () => undefined;

export function useAdminSessionRestore() {
  const restoreSession =
    isAdminMockMode || (import.meta.env.DEV && env.ADMIN_PERMISSION_MOCK)
      ? mockRestoreSession
      : authRuntime.restoreSession;
  return useSessionRecovery(restoreSession, authRuntime.store.getState);
}
