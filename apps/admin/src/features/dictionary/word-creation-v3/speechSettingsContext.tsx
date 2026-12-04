import { createContext, useContext, type ReactNode } from "react";

import { OnlineVoiceDraftContext } from "@tsz/voice-editor/online-draft";

const SpeechSettingsContext = createContext(false);
export const ReadingSpellingSpeechContext = createContext(false);

export function SpeechSettingsProvider({
  children,
  onlineDraft = false,
  loadVoiceCatalogOnMount = true
}: {
  children: ReactNode;
  onlineDraft?: boolean;
  loadVoiceCatalogOnMount?: boolean;
}) {
  return (
    <SpeechSettingsContext.Provider value={loadVoiceCatalogOnMount}>
      <OnlineVoiceDraftContext.Provider value={onlineDraft}>
        {children}
      </OnlineVoiceDraftContext.Provider>
    </SpeechSettingsContext.Provider>
  );
}

export function useGateEmptySpeechSettings() {
  return useContext(SpeechSettingsContext);
}

export function useLoadVoiceCatalogOnMount() {
  return useContext(SpeechSettingsContext);
}
