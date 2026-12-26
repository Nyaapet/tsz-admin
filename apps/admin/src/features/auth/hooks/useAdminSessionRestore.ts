import { useSessionRecovery } from "@tsz/shared/auth";
import { authRuntime, isAdminMockMode } from "@/lib/auth";

const mockRestoreSession = async () => undefined;

export function useAdminSessionRestore() {
  const restoreSession = isAdminMockMode
    ? mockRestoreSession
    : authRuntime.restoreSession;
  return useSessionRecovery(restoreSession, authRuntime.store.getState);
}
