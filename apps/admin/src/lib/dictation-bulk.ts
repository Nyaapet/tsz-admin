import { HttpError, type HttpClient } from "@tsz/api-client/http";

interface BulkApprovalBatch {
  id: string;
  total: number;
  quoted_characters: number;
  max_characters: number;
}

export interface DictationBulkApprovalPlan {
  manifest_hash: string;
  approved: boolean;
  total: number;
  quoted_characters: number;
  max_characters: number;
  batches: BulkApprovalBatch[];
}

const path = "/dictation-bulk-approval";

export function createDictationBulkApproval(http: HttpClient) {
  return {
    async read(signal?: AbortSignal) {
      try {
        return await http.get<DictationBulkApprovalPlan>(path, { signal });
      } catch (error) {
        if (error instanceof HttpError && error.status === 404) return null;
        throw error;
      }
    },
    approve(
      input: Pick<DictationBulkApprovalPlan, "manifest_hash" | "max_characters">
    ) {
      return http.post<DictationBulkApprovalPlan>(path, input);
    }
  };
}
