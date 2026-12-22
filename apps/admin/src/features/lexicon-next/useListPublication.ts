import { useQueries } from "@tanstack/react-query";
import type { NextWorkspaceEntry } from "@tsz/types";
import { publicationResult } from "@/features/lexicon-studio/entryStatus";
import type { LexiconNextRequests } from "@/pages/LexiconNext";

// entry-states 最多接收 50 个不同 ID；共享例句变更不一定增加词条修订号。
export function useListPublication(
  rows: NextWorkspaceEntry[],
  read: LexiconNextRequests["entryStates"],
  medium: string,
  account: string,
  updatedAt: number
) {
  const published = new Map(
    rows.filter((row) => row.status === "published").map((row) => [row.id, row])
  );
  const ids = [...published.keys()];
  const batches: string[][] = [];
  if (read) {
    for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  }
  const results = useQueries({
    queries: batches.map((batch) => ({
      queryKey: [
        "admin-lexicon-next",
        "list-states",
        account,
        medium,
        batch,
        updatedAt
      ],
      queryFn: async () => (await read?.(batch)) ?? [],
      retry: false,
      gcTime: 0,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false
    }))
  });
  const changes = new Map<string, "changed" | "unknown">();
  results.forEach((result, i) => {
    if (result.isPending) return;
    const states = new Map(
      result.data?.map((state) => [state.entry_id, state])
    );
    for (const id of batches[i]!) {
      const row = published.get(id)!;
      const state = states.get(id);
      if (
        result.isError ||
        !state ||
        state.status !== row.status ||
        state.medium_locale !== medium ||
        state.revision !== row.revision ||
        state.lifecycle_revision !== row.lifecycle_revision
      ) {
        changes.set(id, "unknown");
        continue;
      }
      const status = publicationResult(state);
      if (status === "changed" || status === "newDraft")
        changes.set(id, "changed");
      else if (status !== "live") changes.set(id, "unknown");
    }
  });
  return {
    changes,
    pending: results.some((result) => result.isFetching),
    unverified: [...changes.values()].includes("unknown")
  };
}
