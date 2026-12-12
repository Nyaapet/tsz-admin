import { adminAuthorizationIdentity } from "@/lib/adminAuthorization";
import { api, tokens, useAuthStore } from "@/lib/auth";
import { queryClient } from "@/lib/queryClient";
import { createVoiceResolutionCache } from "./voiceResolutionCache";

const cache = createVoiceResolutionCache(
  queryClient,
  () =>
    JSON.stringify([
      tokens.getSessionGeneration(),
      adminAuthorizationIdentity(useAuthStore.getState().profile)
    ]),
  (...args: Parameters<typeof api.speech.resolve>) =>
    api.speech.resolve(...args)
);

const catalogData = new WeakMap<object, unknown>();
queryClient.getQueryCache().subscribe((event) => {
  if (event.type !== "updated" || event.action.type !== "success") return;
  const root = event.query.queryKey[0];
  if (root !== "admin-dubbing-groups-v3" && root !== "admin-speech-voices")
    return;
  const value = event.query.state.data;
  const before = catalogData.get(event.query);
  if (before === value) return;
  catalogData.set(event.query, value);
  if (before !== undefined) cache.invalidate();
});

export const resolveAdminSpeech = cache.resolve;
