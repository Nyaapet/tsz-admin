import { useLayoutEffect, useRef } from "react";
import { Send } from "lucide-react";
import { Alert, Button, Space, Typography } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "./formGenerationMessages";
import type { ExampleRow } from "./useExampleReview";
import type { ExampleValue } from "@tsz/types";

function Summary({ value }: { value: ExampleValue }) {
  return (
    <div>
      <span lang="en">
        {value.level} · {value.text}
      </span>
      {value.translation && <div>{value.translation}</div>}
    </div>
  );
}

export function ExampleConversation({
  row,
  disabled
}: {
  row: ExampleRow;
  disabled: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { data, current } = row;
  const thread = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [data.turns]);
  return (
    <div className="form-review">
      <div ref={thread} className="form-review-thread" aria-live="polite">
        {data.turns?.map(({ question, response }) => (
          <div key={response.request_id} className="form-review-turn">
            <div>{question}</div>
            <div>{response.answer}</div>
            {response.sources.length > 0 && (
              <details>
                <summary>
                  {t("review_sources", { count: response.sources.length })}
                </summary>
                {response.sources.map((s, i) => (
                  <div key={i}>
                    {s.source} · {s.excerpt}
                  </div>
                ))}
              </details>
            )}
          </div>
        ))}
      </div>
      {data.proposal ? (
        <div className="form-review-diff">
          <Typography.Text type="secondary">
            {t("example_before")}
          </Typography.Text>
          <Summary value={current} />
          <strong>{t("example_after")}</strong>
          <Summary value={data.proposal} />
          <Space wrap className="form-review-buttons">
            <Button
              disabled={disabled}
              onClick={() => row.update({ proposal: undefined })}
            >
              {t("review_discard")}
            </Button>
            <Button
              disabled={disabled}
              type="primary"
              onClick={() => row.apply(data.proposal!, "ai")}
            >
              {t("review_accept")}
            </Button>
          </Space>
        </div>
      ) : (
        <div className="form-review-compose">
          <Input.TextArea
            aria-label={t("review_input")}
            autoFocus
            autoSize={{ minRows: 1, maxRows: 5 }}
            maxLength={2000}
            disabled={!row.canAsk}
            placeholder={t("example_prompt")}
            value={data.question ?? ""}
            onChange={(e) => row.update({ question: e.target.value })}
            onKeyDown={(e) => {
              if (
                e.key !== "Enter" ||
                e.shiftKey ||
                e.nativeEvent.isComposing ||
                e.keyCode === 229
              )
                return;
              e.preventDefault();
              if (!e.repeat) void row.send();
            }}
          />
          {data.pending ? (
            <Button onClick={row.stop}>{editor("assistant_stop")}</Button>
          ) : (
            <Button
              icon={<Send />}
              disabled={!row.canAsk || !data.question?.trim()}
              onClick={() => void row.send()}
            >
              {editor("assistant_send")}
            </Button>
          )}
        </div>
      )}
      {data.error && <Alert type="error" title={t(data.error)} />}
    </div>
  );
}
