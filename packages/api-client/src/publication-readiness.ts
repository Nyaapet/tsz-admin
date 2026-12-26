import {
  ClientResponseError,
  createLexiconNextEndpoints
} from "@nyaapet/tsz-frontend-core/api-client";
import type {
  NextPreparedFormAudio,
  NextFollowAlongReadiness,
  NextPublicationBase,
  NextPublicationPreviewWithReadiness
} from "@tsz/types";
import type { HttpClient } from "./http";

const states = new Set([
  "missing_source",
  "not_prepared",
  "preparing",
  "ready",
  "unavailable"
]);

function isReadinessRow(value: unknown): value is NextFollowAlongReadiness {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    (row.locale === "en-GB" || row.locale === "en-US") &&
    typeof row.state === "string" &&
    states.has(row.state) &&
    ["form_id", "pronunciation_id", "message"].every(
      (key) =>
        !(key in row) || (typeof row[key] === "string" && row[key].length > 0)
    ) &&
    Object.keys(row).every((key) =>
      ["locale", "state", "form_id", "pronunciation_id", "message"].includes(
        key
      )
    )
  );
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isFormClip(row: unknown): row is NextPreparedFormAudio {
  if (!row || typeof row !== "object") return false;
  const v = row as Record<string, unknown>;
  return (
    Object.keys(row).length === 3 &&
    (v.locale === "en-GB" || v.locale === "en-US") &&
    typeof v.target_id === "string" &&
    uuid.test(v.target_id) &&
    typeof v.asset_id === "string" &&
    uuid.test(v.asset_id)
  );
}

// Keep the installed core's decoder for the base response. The Admin workspace
// negotiates and validates the extension until its pinned core supports it.
export async function publicationPreviewWithReadiness(
  http: HttpClient,
  id: string,
  input: NextPublicationBase
): Promise<NextPublicationPreviewWithReadiness> {
  const extension: Pick<
    NextPublicationPreviewWithReadiness,
    "follow_along_readiness" | "prepared_form_audio"
  > = {};
  const isolated = createLexiconNextEndpoints({
    ...http,
    async post<T>(
      path: string,
      data?: unknown,
      options?: Parameters<HttpClient["post"]>[2]
    ) {
      const headers = new Headers(options?.headers);
      headers.set("X-TSZ-Follow-Along-Readiness", "v1");
      headers.set("X-TSZ-Next-Form-Audio-Preview", "v1");
      let response: unknown = await http.post<T>(path, data, {
        ...options,
        headers
      });
      if (
        response &&
        typeof response === "object" &&
        "prepared_form_audio" in response
      ) {
        const { prepared_form_audio: clips, ...legacy } = response;
        if (
          !Array.isArray(clips) ||
          !clips.every(isFormClip) ||
          new Set(clips.map((c) => c.target_id.toLowerCase() + ":" + c.locale))
            .size !== clips.length
        )
          throw new ClientResponseError("词形配音检查响应不符合接口契约");
        extension.prepared_form_audio = clips;
        response = legacy;
      }
      if (
        !response ||
        typeof response !== "object" ||
        !("follow_along_readiness" in response)
      ) {
        return response as T;
      }
      const { follow_along_readiness: rows, ...legacy } = response;
      if (
        !Array.isArray(rows) ||
        rows.length !== 2 ||
        !rows.every(isReadinessRow) ||
        new Set(rows.map((row) => row.locale)).size !== 2
      )
        throw new ClientResponseError("跟读发布检查响应不符合接口契约");
      extension.follow_along_readiness = rows;
      return legacy as T;
    }
  });
  const result = await isolated.publicationPreview(id, input);
  return { ...result, ...extension };
}
