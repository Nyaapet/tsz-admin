import { useId, useRef, useEffect, type ReactNode } from "react";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  ChevronRight
} from "lucide-react";
import { Button, Alert } from "@nyaapet/ui/admin/display";
import { useLexiconEditorTranslation } from "../dictionary/i18n/editor";
import type { NextPublicationPreviewWithReadiness } from "@tsz/types";
import type { EntryAssistantIssue } from "./entryAssistant";
import type { ReviewDescription } from "./publicationIssueFocus";

interface ResultProps {
  preview: NextPublicationPreviewWithReadiness;
  checked: boolean;
  problems: EntryAssistantIssue[];
  reviews: EntryAssistantIssue[];
  index?: number;
  selectReview: (index: number) => void;
  openReview: (issue: EntryAssistantIssue) => void;
  locate?: (issue: EntryAssistantIssue) => void;
  describeWarning?: (
    issue: EntryAssistantIssue
  ) => { label: string; canLocate: boolean } | undefined;
  describeReview?: (
    issue: EntryAssistantIssue
  ) => ReviewDescription | undefined;
  pending: boolean;
  disabled: boolean;
  reviewingItem?: string;
  canConfirm: boolean;
  confirm: (
    issue: EntryAssistantIssue,
    event: React.MouseEvent
  ) => Promise<void>;
  prepare?: ReactNode;
  preparationNotice?: ReactNode;
  error?: string;
}
export function PublicationResults({
  preview,
  checked,
  problems,
  reviews,
  index,
  selectReview,
  openReview,
  locate,
  describeWarning,
  describeReview,
  pending,
  disabled,
  reviewingItem,
  canConfirm,
  confirm,
  prepare,
  preparationNotice,
  error
}: ResultProps) {
  const { t } = useLexiconEditorTranslation();
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const item = index === undefined ? undefined : reviews[index];
  const anchor = useRef<string>(undefined);
  useEffect(() => {
    if (item && anchor.current && anchor.current !== item.review_item_id)
      title.current?.focus();
    anchor.current = item?.review_item_id;
  }, [item]);
  if (item && index !== undefined) {
    const review = describeReview?.(item);
    return (
      <div className="review-confirmation">
        <h2 ref={title} tabIndex={-1}>
          {review?.label ?? t("review_pending_examples")}
        </h2>
        <Alert type="warning" title={item.message} />
        {error && <Alert type="error" title={error} />}
        {review ? (
          <dl className="lexicon-review-example">
            {review.definition && (
              <div>
                <dt>{t("review_example_definition")}</dt>
                <dd lang="en">{review.definition}</dd>
              </div>
            )}
            <div>
              <dt>{t("review_example_original")}</dt>
              <dd lang="en">{review.original}</dd>
            </div>
            {review.translation && (
              <div>
                <dt>
                  {[t("review_example_translation"), review.translationInfo]
                    .filter(Boolean)
                    .join(" · ")}
                </dt>
                <dd>{review.translation}</dd>
              </div>
            )}
          </dl>
        ) : (
          <p>{t("review_example_unavailable")}</p>
        )}
        {reviews.length > 1 && (
          <div className="review-dir-foot review-item-pager">
            <Button
              type="text"
              disabled={pending || index === 0}
              onClick={() => selectReview(index - 1)}
            >
              {t("review_previous")}
            </Button>
            <span>
              {index + 1} / {reviews.length}
            </span>
            <Button
              type="text"
              disabled={pending || index === reviews.length - 1}
              onClick={() => selectReview(index + 1)}
            >
              {t("review_next")}
            </Button>
          </div>
        )}
        {review && (
          <div className="review-confirm-actions">
            {review.canLocate !== false && locate && (
              <Button
                disabled={pending || disabled}
                aria-label={t("review_locate_example") + " " + review.label}
                onClick={() => locate(item)}
              >
                {t("review_locate_example")}
              </Button>
            )}
            {item.review_item_id && item.content_version && canConfirm && (
              <Button
                type="primary"
                disabled={pending}
                loading={reviewingItem === item.review_item_id}
                aria-label={t("review_confirm_item") + " " + review.label}
                onClick={(event) => void confirm(item, event)}
              >
                {t("review_confirm_item")}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  const follow = preview.follow_along_readiness;
  return (
    <div className="review-results">
      <div className={"review-verdict " + (checked ? "pass" : "wait")}>
        {checked ? <CircleCheck /> : <CircleAlert />}
        <strong>{t(checked ? "review_allowed" : "review_denied")}</strong>
        <span>
          {[
            problems.length
              ? t("review_incomplete_count", { count: problems.length })
              : null,
            reviews.length
              ? t("review_pending_count", { count: reviews.length })
              : null
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      {preparationNotice}
      {!!problems.length && (
        <section>
          <h3>
            {t("review_fill")} <small>{problems.length}</small>
          </h3>
          <ul>
            {problems.map((issue, i) => {
              const location = describeWarning?.(issue);
              const message =
                issue.field === "equivalents"
                  ? t("next_editor_add_explanation_or_equivalent")
                  : issue.message;
              if (location?.label)
                return (
                  <li className="review-task" key={i}>
                    <div>
                      <strong id={id + i}>{location.label}</strong>
                      <p>{message}</p>
                    </div>
                    {locate && (
                      <Button
                        type="link"
                        size="small"
                        aria-describedby={id + i}
                        aria-label={t("review_fix") + " " + message}
                        onClick={() => locate(issue)}
                      >
                        {t("review_fix")}
                        <ArrowRight />
                      </Button>
                    )}
                  </li>
                );
              return (
                <li key={i}>
                  {locate ? (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => locate(issue)}
                    >
                      {message}
                    </Button>
                  ) : (
                    message
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!!reviews.length && (
        <section>
          <h3>
            {t("review_pending_sentences")} <small>{reviews.length}</small>
          </h3>
          {reviews.map((issue, i) => {
            const desc = describeReview?.(issue);
            return (
              <div className="review-task" key={issue.review_item_id ?? i}>
                <div>
                  <strong>
                    {desc?.label ?? t("review_example_unavailable")}
                  </strong>
                  <p>{issue.message}</p>
                </div>
                {desc && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => openReview(issue)}
                  >
                    {t("review_review_items")}
                    <ChevronRight />
                  </Button>
                )}
              </div>
            );
          })}
        </section>
      )}
      {(!!preview.warnings.length || !!follow?.length) && (
        <section>
          <h3>{t("review_no_block")}</h3>
          {!!preview.warnings.length && (
            <>
              <strong>{t("next_editor_publish_reminder")}</strong>
              <ul>
                {preview.warnings.map((issue, i) => {
                  const warning = describeWarning?.(issue);
                  return (
                    <li key={i}>
                      {warning?.canLocate && locate ? (
                        <Button
                          type="link"
                          size="small"
                          onClick={() => locate(issue)}
                        >
                          {warning.label}
                        </Button>
                      ) : (
                        warning?.label
                      )}
                      {warning?.label && " · "}
                      {issue.message}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {!!follow?.length && (
            <>
              <strong>{t("panel_follow_along_readiness")}</strong>
              {follow.map((row) => {
                const uk = row.locale === "en-GB",
                  accent = t(uk ? "dialect_uk" : "dialect_us");
                const keys = {
                  missing_source: "panel_follow_along_missing",
                  not_prepared: "panel_follow_along_not_prepared",
                  preparing: "panel_follow_along_preparing",
                  ready: "panel_follow_along_ready",
                  unavailable: "panel_follow_along_unavailable"
                } as const;
                const label = t(keys[row.state], { accent }),
                  node = row.pronunciation_id ?? row.form_id;
                return (
                  <div className="review-task" key={row.locale}>
                    <div>
                      <span>{label}</span>
                      {row.message &&
                        !preview.issues.some(
                          (issue) => issue.message === row.message
                        ) && <p>{row.message}</p>}
                    </div>
                    {node &&
                      locate &&
                      row.state !== "ready" &&
                      row.state !== "preparing" && (
                        <Button
                          size="small"
                          type="link"
                          onClick={() =>
                            locate({
                              node_id: node,
                              field: "follow_along_readiness",
                              target_locale: row.locale,
                              message: label
                            })
                          }
                        >
                          {t(
                            uk
                              ? "panel_follow_along_configure_uk"
                              : "panel_follow_along_configure_us"
                          )}
                        </Button>
                      )}
                  </div>
                );
              })}
            </>
          )}
        </section>
      )}
      {prepare}
    </div>
  );
}
