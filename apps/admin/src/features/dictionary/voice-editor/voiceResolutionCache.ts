import type { QueryClient } from "@tanstack/react-query";

const KEY = "admin-speech-resolution";

export function createVoiceResolutionCache<Input extends object, Result>(
  client: QueryClient,
  authorization: () => string,
  request: (input: Input, signal?: AbortSignal) => Promise<Result>
) {
  let catalogGeneration = 0;
  return {
    async resolve(input: Input, signal?: AbortSignal): Promise<Result> {
      signal?.throwIfAborted();
      const owner = authorization();
      const catalog = catalogGeneration;
      const response = client.fetchQuery({
        queryKey: [KEY, owner, catalog, input],
        queryFn: ({ signal }) => request(input, signal),
        staleTime: 3_000,
        gcTime: 4_000,
        retry: false
      });
      // A caller may unmount without cancelling the request shared by other editors.
      let removeAbortListener: (() => void) | undefined;
      try {
        const result = signal
          ? await Promise.race([
              response,
              new Promise<never>((_resolve, reject) => {
                const abort = () =>
                  reject(
                    signal.reason ?? new DOMException("Aborted", "AbortError")
                  );
                signal.addEventListener("abort", abort, { once: true });
                removeAbortListener = () =>
                  signal.removeEventListener("abort", abort);
                if (signal.aborted) abort();
              })
            ])
          : await response;
        if (owner !== authorization() || catalog !== catalogGeneration)
          throw new DOMException("The speech context changed", "AbortError");
        return result;
      } finally {
        removeAbortListener?.();
      }
    },
    invalidate() {
      catalogGeneration++;
      client.removeQueries({ queryKey: [KEY] });
    }
  };
}
