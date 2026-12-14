import type { NextPublicationPreview } from "@nyaapet/tsz-frontend-core/types";

export interface NextFollowAlongReadiness {
  locale: "en-GB" | "en-US";
  state:
    "missing_source" | "not_prepared" | "preparing" | "ready" | "unavailable";
  form_id?: string;
  pronunciation_id?: string;
  message?: string;
}

export interface NextPublicationPreviewWithReadiness extends NextPublicationPreview {
  follow_along_readiness?: NextFollowAlongReadiness[];
}
