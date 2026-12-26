import type { NextPublicationPreview } from "@nyaapet/tsz-frontend-core/types";

export interface NextFollowAlongReadiness {
  locale: "en-GB" | "en-US";
  state:
    "missing_source" | "not_prepared" | "preparing" | "ready" | "unavailable";
  form_id?: string;
  pronunciation_id?: string;
  message?: string;
}

export interface NextPreparedFormAudio {
  target_id: string;
  locale: "en-GB" | "en-US";
  asset_id: string;
}

export interface NextPublicationPreviewWithReadiness extends NextPublicationPreview {
  prepared_form_audio?: NextPreparedFormAudio[];
  follow_along_readiness?: NextFollowAlongReadiness[];
}
