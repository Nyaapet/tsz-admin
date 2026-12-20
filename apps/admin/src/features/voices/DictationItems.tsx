import { useEffect, useRef, useState } from "react";
import type {
  DictationBatch,
  DictationBatchItem,
  DictationReviewItem
} from "@tsz/types";
import {
  Alert,
  Button,
  Card,
  Flex,
  Space,
  Tag,
  VoiceDisplayName
} from "@tsz/ui/admin/display";
import { Checkbox, Input } from "@tsz/ui/admin/forms";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { api } from "@/lib/auth";
import { useVoiceTranslation } from "./i18n";

function previewKey(item: DictationBatchItem) {
  return JSON.stringify([item.id, item.asset_id, item.sha256]);
}

async function playBlob(
  audio: HTMLAudioElement,
  blob: Blob,
  signal: AbortSignal
) {
  const url = URL.createObjectURL(blob);
  let cancel: (() => void) | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error("Audio playback failed"));
      cancel = () => {
        audio.pause();
        resolve();
      };
      signal.addEventListener("abort", cancel, { once: true });
      audio.src = url;
      void audio.play().catch(reject);
    });
  } finally {
    if (cancel) signal.removeEventListener("abort", cancel);
    audio.onended = null;
    audio.onerror = null;
    URL.revokeObjectURL(url);
  }
}

function usePreview() {
  const [playing, setPlaying] = useState<string>();
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set());
  const [failure, setFailure] = useState<
    "dictation_bad_digest" | "dictation_play_error"
  >();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function preview(items: DictationBatchItem[]) {
    request.current?.abort();
    request.current = null;
    setPlaying(undefined);
    setFailure(undefined);
    if (!items.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    try {
      const audio = new Audio();
      for (const item of items) {
        if (!item.asset_id || !item.sha256) return;
        const key = previewKey(item);
        setPlaying(key);
        const blob = await api.audioAssets.content(item.asset_id, signal);
        const digest = await crypto.subtle.digest(
          "SHA-256",
          await blob.arrayBuffer()
        );
        if (signal.aborted) return;
        const hex = Array.from(new Uint8Array(digest), (n) =>
          n.toString(16).padStart(2, "0")
        ).join("");
        if (hex !== item.sha256) {
          setFailure("dictation_bad_digest");
          return;
        }
        await playBlob(audio, blob, signal);
        if (signal.aborted) return;
        setHeard((keys) => new Set([...keys, key]));
      }
    } catch {
      if (!signal.aborted) setFailure("dictation_play_error");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPlaying(undefined);
      }
    }
  }
  return { playing, heard, failure, preview };
}

export function DictationItems({
  batch,
  busy,
  review
}: {
  batch: DictationBatch;
  busy: boolean;
  review: (items: DictationReviewItem[], onSuccess?: () => void) => void;
}) {
  const { t } = useVoiceTranslation();
  const { playing, heard, failure, preview } = usePreview();
  const reviewing = batch.state === "review";
  const [filtered, setFiltered] = useState(reviewing);
  const [numbers, setNumbers] = useState("");
  const knownNumbers = new Set(
    batch.items.map((item) => item.candidate.source_id)
  );
  const selected = new Set(
    numbers.split(/[\r\n]+/).flatMap((line) => {
      const number = line.trim();
      return knownNumbers.has(number)
        ? [number]
        : number.split(/[\s,，、;；]+/).filter(Boolean);
    })
  );
  const queue = batch.items.filter(
    (item) =>
      selected.has(item.candidate.source_id) &&
      !item.accepted &&
      !item.publication_id &&
      item.asset_id &&
      item.sha256
  );
  const unavailable = selected.size !== queue.length;
  const unheard = queue.filter((item) => !heard.has(previewKey(item)));
  const nowPlaying = batch.items.find((item) => previewKey(item) === playing);
  const canApprove =
    reviewing &&
    !busy &&
    !playing &&
    !unavailable &&
    queue.length > 0 &&
    unheard.length === 0;

  function approveQueue() {
    if (!canApprove) return;
    review(
      queue.flatMap(({ id, sha256 }) =>
        sha256 ? [{ item_id: id, sha256, accepted: true }] : []
      ),
      () => setNumbers("")
    );
  }
  const items = filtered
    ? batch.items.filter((i) => (reviewing ? !i.accepted : !!i.error))
    : batch.items;
  function actions(item: DictationBatchItem) {
    const key = previewKey(item);
    const decide = (accepted: boolean) => {
      if (!busy && !playing && item.sha256 && heard.has(key))
        review([{ item_id: item.id, sha256: item.sha256, accepted }]);
    };
    return (
      <Space>
        {item.asset_id && item.sha256 && (
          <Button
            type="link"
            size="small"
            disabled={busy}
            onClick={() => void preview(playing === key ? [] : [item])}
          >
            {t(playing === key ? "dictation_stop" : "preview")}
          </Button>
        )}
        {batch.state === "review" && !item.accepted && (
          <>
            <Button
              type="link"
              size="small"
              disabled={busy || !!playing || !heard.has(key)}
              onClick={() => decide(true)}
            >
              {t("dictation_accept")}
            </Button>
            <Button
              type="link"
              size="small"
              danger
              disabled={
                busy || !!playing || !heard.has(key) || item.accepted === false
              }
              onClick={() => decide(false)}
            >
              {t("dictation_reject")}
            </Button>
          </>
        )}
      </Space>
    );
  }
  return (
    <Card
      aria-labelledby="dictation-items"
      title={<h2 id="dictation-items">{t("dictation_details")}</h2>}
    >
      {batch.state === "review" && (
        <Alert type="info" title={t("dictation_review_note")} />
      )}
      {reviewing && (
        <Flex vertical gap={8}>
          <label htmlFor="dictation-review-numbers">
            {t("dictation_review_numbers")}
          </label>
          <Input.TextArea
            id="dictation-review-numbers"
            rows={2}
            value={numbers}
            placeholder={t("dictation_review_paste")}
            disabled={busy || !!playing}
            onChange={(event) => setNumbers(event.target.value)}
          />
          {unavailable && (
            <Alert type="warning" title={t("dictation_review_unavailable")} />
          )}
          <Space wrap>
            <Button
              disabled={!playing && (busy || unavailable || !unheard.length)}
              onClick={() => void preview(playing ? [] : unheard)}
            >
              {t(
                playing
                  ? "dictation_review_stop_queue"
                  : "dictation_review_play_queue"
              )}
            </Button>
            <Button
              type="primary"
              disabled={!canApprove}
              onClick={approveQueue}
            >
              {t("dictation_review_accept_queue", { count: queue.length })}
            </Button>
            {queue.length > 0 && (
              <span role="status">
                {t("dictation_review_heard", {
                  done: queue.length - unheard.length,
                  total: queue.length
                })}
              </span>
            )}
          </Space>
          {nowPlaying && (
            <span>
              {nowPlaying.candidate.source_id} ·{" "}
              {t(nowPlaying.candidate.accent === "uk" ? "british" : "american")}{" "}
              · {nowPlaying.candidate.sentence}
            </span>
          )}
        </Flex>
      )}
      {failure && <Alert type="error" title={t(failure)} />}
      <AdminTable<DictationBatchItem>
        tableId="dictation-items"
        rowKey="id"
        toolbar={
          (reviewing || filtered || batch.items.some((i) => i.error)) && (
            <Checkbox
              checked={filtered}
              onChange={(e) => setFiltered(e.target.checked)}
            >
              {t(reviewing ? "dictation_unreviewed" : "dictation_errors")}
            </Checkbox>
          )
        }
        locale={{
          emptyText: (
            <TableEmptyState
              message={t("dictation_empty_items")}
              filtered={filtered}
              onResetFilters={() => setFiltered(false)}
            />
          )
        }}
        dataSource={items}
        size="small"
        pagination={{ pageSize: 20, showSizeChanger: false }}
        scroll={{ x: 1050 }}
        columns={[
          {
            key: "source",
            title: t("dictation_number"),
            width: 90,
            render: (_, i) => i.candidate.source_id
          },
          {
            key: "sentence",
            title: t("dictation_sentence"),
            width: 320,
            render: (_, i) => (
              <>
                {i.candidate.sentence} <Tag>{i.candidate.min_level}</Tag>
              </>
            )
          },
          {
            key: "answer",
            title: t("dictation_answer"),
            width: 110,
            render: (_, i) => i.candidate.answer
          },
          {
            key: "voice",
            title: t("voice"),
            width: 220,
            render: (_, i) => (
              <>
                {t(i.candidate.accent === "uk" ? "british" : "american")}{" "}
                {i.voice && (
                  <VoiceDisplayName displayName={i.voice} genderLabel="" />
                )}
              </>
            )
          },
          {
            key: "characters",
            dataIndex: "characters",
            title: t("dictation_chars"),
            width: 100
          },
          {
            key: "state",
            title: t("dictation_status"),
            width: 135,
            render: (_, i) =>
              i.error ? (
                <Tag color="error">{i.error}</Tag>
              ) : i.accepted === null ? (
                i.asset_id ? (
                  <Tag color="warning">{t("dictation_review")}</Tag>
                ) : (
                  "—"
                )
              ) : (
                <Tag color={i.accepted ? "success" : "error"}>
                  {t(i.accepted ? "dictation_accepted" : "dictation_rejected")}
                </Tag>
              )
          },
          {
            key: "actions",
            title: t("actions"),
            width: 190,
            render: (_, i) => actions(i)
          }
        ]}
      />
    </Card>
  );
}
