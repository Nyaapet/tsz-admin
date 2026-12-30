import type { HttpClient } from "./http";
import type {
  RecognitionBatch,
  RecognitionCreate,
  RecognitionOverview,
  RecognitionPage,
  RecognitionPeer,
  RecognitionReview
} from "@tsz/types";
import { ClientResponseError } from "@nyaapet/tsz-frontend-core/api-client";

const root = "/lexicon-next/recognition";
const invalid = () => {
  throw new ClientResponseError("单选练习资料响应不符合接口契约");
};
function batch(data: RecognitionBatch) {
  if (
    !data?.id ||
    typeof data.paused !== "boolean" ||
    typeof data.pool_ready !== "boolean" ||
    typeof data.gap_only !== "boolean" ||
    data.group_ready + data.group_failed > data.group_total ||
    data.group_total > data.total ||
    typeof data.use_ai !== "boolean" ||
    data.prepared > data.total ||
    data.queued + data.running > data.total ||
    ![
      data.prepared,
      data.group_total,
      data.group_ready,
      data.group_failed,
      data.queued,
      data.running,
      data.total,
      data.approved,
      data.review,
      data.stale,
      data.failed
    ].every((x) => Number.isSafeInteger(x) && x >= 0)
  )
    invalid();
  return data;
}
function query(params: Record<string, string | number | undefined>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== "") q.set(k, String(v));
  return q.toString();
}
export function createRecognition(http: HttpClient) {
  return {
    async overview() {
      const data = await http.get<RecognitionOverview>(root + "/overview");
      if (
        !Number.isSafeInteger(data?.remaining) ||
        !Array.isArray(data.batches) ||
        !Array.isArray(data.categories) ||
        !Array.isArray(data.levels)
      )
        invalid();
      data.batches.forEach(batch);
      return data;
    },
    async index() {
      const result = await http.post<{ remaining: number; indexed: number }>(
        root + "/index",
        {}
      );
      if (
        !Number.isSafeInteger(result?.remaining) ||
        !Number.isSafeInteger(result.indexed)
      )
        invalid();
      return result;
    },
    async create(input: RecognitionCreate) {
      return batch(await http.post<RecognitionBatch>(root + "/batches", input));
    },
    async step(id: string) {
      return batch(
        await http.post<RecognitionBatch>(
          root + "/batches/" + encodeURIComponent(id) + "/step",
          {}
        )
      );
    },
    async control(id: string, action: "pause" | "resume" | "retry") {
      return batch(
        await http.post<RecognitionBatch>(
          root + "/batches/" + encodeURIComponent(id) + "/control",
          { action }
        )
      );
    },
    async items(filters: {
      page: number;
      batch_id?: string;
      entry_id?: string;
      level?: string;
      status?: string;
      q?: string;
    }) {
      const data = await http.get<RecognitionPage>(
        root + "/items?" + query(filters)
      );
      if (
        !Number.isSafeInteger(data?.total) ||
        !Array.isArray(data.items) ||
        data.items.some(
          (x) =>
            !x?.source?.meaning_id ||
            !x.id ||
            !Number.isSafeInteger(x.revision) ||
            !Array.isArray(x.issues)
        )
      )
        invalid();
      return data;
    },
    async options(source_id: string, q: string) {
      const data = await http.get<RecognitionPeer[]>(
        root + "/options?" + query({ source_id, q })
      );
      if (
        !Array.isArray(data) ||
        data.some((x) => !x?.id || !x.definition || !x.word)
      )
        invalid();
      return data;
    },
    async review(input: RecognitionReview) {
      const data = await http.post<{ updated: number }>(
        root + "/review",
        input
      );
      if (data?.updated !== input.items.length) invalid();
      return data;
    }
  };
}
