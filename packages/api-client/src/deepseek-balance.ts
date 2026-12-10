import { ClientResponseError } from "@nyaapet/tsz-frontend-core/api-client";
import type { HttpClient } from "./http";

export interface DeepSeekBalance {
  balance_infos: {
    currency: "CNY" | "USD";
    total_balance: string;
  }[];
}

export async function getDeepSeekBalance(
  http: HttpClient,
  options?: { signal?: AbortSignal }
): Promise<DeepSeekBalance> {
  const result = await http.get<DeepSeekBalance>(
    "/ai-ledger/deepseek-balance",
    options
  );
  if (
    !Array.isArray(result?.balance_infos) ||
    result.balance_infos.length === 0 ||
    result.balance_infos.some(
      (balance) =>
        (balance?.currency !== "CNY" && balance?.currency !== "USD") ||
        typeof balance.total_balance !== "string" ||
        !/^-?[0-9]+(\.[0-9]+)?$/.test(balance.total_balance)
    )
  ) {
    throw new ClientResponseError("DeepSeek balance response is invalid");
  }
  return result;
}
