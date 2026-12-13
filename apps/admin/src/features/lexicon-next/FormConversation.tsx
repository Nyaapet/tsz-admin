import { Alert, Button, Space, Tag, Typography } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { useLayoutEffect, useRef } from "react";
import { ArrowRight, Send, Sparkles, X } from "lucide-react";
import type { FormField } from "@tsz/types";
import type { ReviewRow } from "./useFormReview";

const dialects = { uk: "英式", us: "美式" };
const fields = { spelling: "拼写", dict_phonetic: "词典音标" };
function fieldName(scope: FormField) {
  return dialects[scope.dialect] + fields[scope.field];
}

export function ReviewActions({
  row,
  label
}: {
  row: ReviewRow;
  label: string;
}) {
  const { data, disabled } = row;
  return (
    <Space size={4}>
      <Button
        type="link"
        size="small"
        disabled={disabled}
        icon={<Sparkles />}
        aria-label={"询问" + label}
        aria-expanded={!!row.active}
        onClick={() => (row.active && !data.editing ? row.close() : row.open())}
      >
        {row.active && !data.editing
          ? "收起"
          : data.turns.length
            ? "对话 " + data.turns.length
            : "提问"}
      </Button>
      <Button
        type="link"
        size="small"
        disabled={disabled}
        aria-label={"编辑" + label}
        onClick={row.edit}
      >
        编辑
      </Button>
    </Space>
  );
}

export function ReviewStatus({ row }: { row: ReviewRow }) {
  const { data } = row;
  if (data.pending) return <Tag color="processing">回答中</Tag>;
  if (data.editing || data.proposal)
    return <Tag color="warning">{data.editing ? "编辑中" : "待确认"}</Tag>;
  const version = data.versions.at(-1);
  return version ? <Tag color="processing">{version.kind}</Tag> : null;
}

export function FormConversation({
  row,
  label
}: {
  row: ReviewRow;
  label: string;
}) {
  const { active, data, disabled, current } = row;
  const thread = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const editingNow = !!data.editing;
  useLayoutEffect(() => {
    if (active) panel.current?.scrollIntoView?.({ block: "nearest" });
  }, [active, editingNow, data.turns.length]);
  useLayoutEffect(() => {
    const view = thread.current;
    if (view) view.scrollTop = view.scrollHeight;
  }, [data.turns.length, active]);
  if (!active) return null;
  const { editing, proposal, pending } = data;
  const scope = active.scope;
  const latestProposal = [...data.turns]
    .reverse()
    .find((turn) => turn.response.result_type === "proposal");
  const diff = latestProposal?.response.changes;
  return (
    <div
      ref={panel}
      className="form-review"
      role="region"
      aria-label={label + "核对"}
    >
      <div className="form-review-header">
        <Space wrap>
          <strong>
            {label} · {scope ? fieldName(scope) : current.uk.spelling}
          </strong>
          {data.versions.length > 0 && (
            <>
              <Button
                size="small"
                type="link"
                disabled={disabled}
                onClick={row.undo}
              >
                撤销
              </Button>
              <Button
                size="small"
                type="link"
                disabled={disabled}
                onClick={row.restore}
              >
                恢复本条
              </Button>
            </>
          )}
        </Space>
        <Button
          type="text"
          size="small"
          aria-label="收起核对"
          icon={<X />}
          onClick={row.close}
        />
      </div>
      {editing ? (
        <>
          <div className="form-review-fields">
            {(["uk", "us"] as const).flatMap((dialect) =>
              (["spelling", "dict_phonetic"] as const).map((field) => {
                const name = fieldName({ field, dialect });
                return (
                  <label key={name}>
                    {name}
                    <Input
                      aria-label={name}
                      disabled={disabled}
                      maxLength={field === "spelling" ? 100 : 200}
                      value={editing[dialect][field]}
                      onChange={(e) =>
                        row.update({
                          editing: {
                            ...editing,
                            [dialect]: {
                              ...editing[dialect],
                              [field]: e.target.value
                            }
                          },
                          error: undefined
                        })
                      }
                    />
                  </label>
                );
              })
            )}
          </div>
          <Space className="form-review-buttons">
            <Button
              size="small"
              onClick={() =>
                row.update({ editing: undefined, error: undefined })
              }
            >
              取消编辑
            </Button>
            <Button
              size="small"
              disabled={disabled}
              type="primary"
              onClick={() => row.apply(editing, "手动修改")}
            >
              应用到候选
            </Button>
          </Space>
        </>
      ) : (
        <>
          {row.configured && (
            <details>
              <summary>查看原始生成结果</summary>
              <div>
                英式　{row.original.uk.spelling}　
                {row.original.uk.dict_phonetic}
              </div>
              <div>
                美式　{row.original.us.spelling}　
                {row.original.us.dict_phonetic}
              </div>
              <Button
                size="small"
                disabled={disabled || !!pending}
                onClick={() =>
                  row.update({ editing: row.original, error: undefined })
                }
              >
                基于原始结果编辑
              </Button>
            </details>
          )}
          <div
            ref={thread}
            className="form-review-thread"
            role="log"
            aria-label="对话记录"
          >
            {data.turns.map(({ question, response }) => (
              <div className="form-review-turn" key={response.request_id}>
                <Typography.Text type="secondary">{question}</Typography.Text>
                <div>
                  {response.result_type === "insufficient_evidence" && (
                    <Tag color="warning">依据不足</Tag>
                  )}
                  {response.answer}
                </div>
                {response.sources.length > 0 && (
                  <details>
                    <summary>参考依据（{response.sources.length}）</summary>
                    {response.sources.map((s, index) => (
                      <p key={index}>
                        {s.source} · {s.locator}
                        <br />
                        {s.excerpt}
                      </p>
                    ))}
                  </details>
                )}
                {response.changes.length > 0 &&
                  (!proposal || response !== latestProposal?.response) && (
                    <Typography.Text type="secondary">
                      {response.changes
                        .map((c) => fieldName(c) + " → " + c.after)
                        .join("，")}
                    </Typography.Text>
                  )}
              </div>
            ))}
            {pending && (
              <div role="status">
                正在核对{scope ? fieldName(scope) : label}…
              </div>
            )}
          </div>
          {proposal && (
            <div className="form-review-diff">
              <strong>建议修改{label}</strong>
              {diff?.map((c) => (
                <div key={fieldName(c)} className="form-review-change">
                  <span>{fieldName(c)}</span>
                  <del>{c.before || "空"}</del>
                  <ArrowRight size={15} aria-hidden="true" />
                  <strong>{c.after}</strong>
                </div>
              ))}
              <Space wrap className="form-review-buttons">
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  onClick={() =>
                    row.update({ proposal: undefined, error: undefined })
                  }
                >
                  放弃建议
                </Button>
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  onClick={() =>
                    row.update({ editing: proposal, error: undefined })
                  }
                >
                  编辑建议
                </Button>
                <Button
                  size="small"
                  disabled={disabled || !!pending}
                  type="primary"
                  onClick={() => row.apply(proposal, "AI 已调整")}
                >
                  采纳修改
                </Button>
              </Space>
            </div>
          )}
          <Space wrap size={4} className="form-review-quick">
            {["解释原因", "核对词典", "检查发音", "重新生成本条"].map(
              (action) => (
                <Button
                  key={action}
                  size="small"
                  disabled={!row.canAsk || !!pending}
                  onClick={() => void row.send(action)}
                >
                  {action}
                </Button>
              )
            )}
          </Space>
          <div className="form-review-compose">
            <Input.TextArea
              aria-label="向 AI 提问"
              autoFocus
              onKeyDown={(e) => {
                if (
                  e.key !== "Enter" ||
                  e.shiftKey ||
                  e.nativeEvent.isComposing ||
                  e.keyCode === 229
                )
                  return;
                e.preventDefault();
                if (!e.repeat && !pending && row.canAsk)
                  void row.send(data.question);
              }}
              autoSize={{ minRows: 1, maxRows: 5 }}
              maxLength={2000}
              disabled={disabled || !!pending}
              value={data.question}
              placeholder={
                proposal
                  ? "继续调整这条建议…"
                  : "询问" +
                    (scope ? fieldName(scope) : label) +
                    "，或说明想怎么改…"
              }
              onChange={(e) => row.update({ question: e.target.value })}
            />
            {pending ? (
              <Button onClick={row.stop}>停止</Button>
            ) : (
              <Button
                icon={<Send />}
                type={proposal ? undefined : "primary"}
                disabled={!row.canAsk || !data.question.trim()}
                onClick={() => void row.send(data.question)}
              >
                发送
              </Button>
            )}
          </div>
        </>
      )}
      {data.error && <Alert type="error" title={data.error} />}
    </div>
  );
}
