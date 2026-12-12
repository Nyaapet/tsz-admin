import {
  createHttpClient,
  createInterfaceCapabilitiesEndpoint,
  decodeInterfaceLocale
} from "@tsz/api-client";
import { createInterfacePreferences } from "@tsz/shared/i18n/preferences";
import {
  api,
  authRuntime,
  clearRecentlyConfirmedAdminProfile,
  recentlyConfirmedAdminProfile,
  useAuthStore
} from "./auth";
import { env } from "./env";

const directory = createInterfaceCapabilitiesEndpoint(
  createHttpClient({ baseUrl: env.API_BASE_URL })
);

type Directory = Awaited<ReturnType<typeof directory>>;
let loadedDirectory: { value: Directory; expiresAt: number } | undefined;
let loadingDirectory: Promise<Directory> | undefined;

function adminDirectory() {
  if (
    loadedDirectory &&
    Date.now() < loadedDirectory.expiresAt &&
    recentlyConfirmedAdminProfile()
  )
    return Promise.resolve(loadedDirectory.value);
  loadingDirectory ??= directory("admin")
    .then((value) => {
      loadedDirectory = { value, expiresAt: Date.now() + 30_000 };
      return value;
    })
    .finally(() => {
      loadingDirectory = undefined;
    });
  return loadingDirectory;
}

export const interfacePreferences = createInterfacePreferences({
  surface: "admin",
  getSession: () => ({
    accountId: useAuthStore.getState().profile?.id ?? null,
    generation: authRuntime.tokens.getSessionGeneration()
  }),
  capabilities: adminDirectory,
  read: async () => {
    const profile = recentlyConfirmedAdminProfile() ?? (await api.profile());
    const value = profile.preferences?.interface_locale;
    return value === undefined ? undefined : decodeInterfaceLocale(value);
  },
  write: async (interface_locale) => {
    clearRecentlyConfirmedAdminProfile();
    try {
      return decodeInterfaceLocale(
        (await api.updateProfilePreferences({ interface_locale })).preferences
          .interface_locale
      );
    } finally {
      clearRecentlyConfirmedAdminProfile();
    }
  },
  getStorage: () => window.localStorage,
  browserLanguages: () => navigator.languages
});

export function refreshAdminProfileAndInterfacePreferences() {
  loadedDirectory = undefined;
  const state = useAuthStore.getState();
  if (state.reauthenticationRequired) {
    return interfacePreferences.refresh(
      Promise.resolve(state.profile?.preferences?.interface_locale)
    );
  }
  if (!authRuntime.tokens.getToken()) return interfacePreferences.refresh();
  const accountPreference = authRuntime
    .refreshProfile()
    .then(() => useAuthStore.getState().profile?.preferences?.interface_locale);
  return interfacePreferences.refresh(accountPreference);
}
