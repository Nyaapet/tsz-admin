import { useQuery } from "@tanstack/react-query";
import { api, useAuthStore } from "@/lib/auth";
import { PreA1Context } from "@/features/lexicon-next/preA1";
import { SentenceLibrary } from "@/features/sentences/SentenceLibrary";

export function LegacySentencesPage() {
  const account = useAuthStore((state) => state.profile?.id);
  const capability = useQuery({
    queryKey: ["admin-lexicon-next", "capabilities", account],
    queryFn: () => api.lexiconNext.capabilities(),
    enabled: !!account,
    retry: false
  });
  return (
    <PreA1Context.Provider value={capability.data}>
      <SentenceLibrary />
    </PreA1Context.Provider>
  );
}

export function SentencesTrashPage() {
  return <SentenceLibrary trash />;
}
