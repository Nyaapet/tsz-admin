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
  Space,
  Tag,
  VoiceDisplayName
} from "@tsz/ui/admin/display";
import { Checkbox } from "@tsz/ui/admin/forms";
import { AdminTable } from "@/components/AdminTable";
import { TableEmptyState } from "@/components/TableEmptyState";
import { api } from "@/lib/auth";
import { useVoiceTranslation } from "./i18n";

function usePreview() {
  const [playing, setPlaying] = useState<string>();
  const [heard, setHeard] = useState<string>();
  const [failure, setFailure] = useState<
    "dictation_bad_digest" | "dictation_play_error"
  >();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function preview(item: DictationBatchItem, key: string) {
    request.current?.abort();
    setPlaying(undefined);
    setHeard(undefined);
    setFailure(undefined);
    if (!item.asset_id || !item.sha256 || key === playing) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setPlaying(key);
    try {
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
        setPlaying(undefined);
        return;
      }
      const audio = new Audio();
      const url = URL.createObjectURL(blob);
      signal.addEventListener(
        "abort",
        () => {
          audio.onended = null;
          audio.onerror = null;
          audio.pause();
          URL.revokeObjectURL(url);
        },
        { once: true }
      );
      audio.onended = () => {
        controller.abort();
        setPlaying(undefined);
        setHeard(key);
      };
      audio.onerror = () => {
        controller.abort();
        setPlaying(undefined);
        setFailure("dictation_play_error");
      };
      audio.src = url;
      await audio.play();
    } catch {
      if (!signal.aborted) {
        controller.abort();
        setFailure("dictation_play_error");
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
  review: (item: DictationReviewItem) => void;
}) {
  const { t } = useVoiceTranslation();
  const { playing, heard, failure, preview } = usePreview();
  const reviewing = batch.state === "review";
  const [filtered, setFiltered] = useState(reviewing);
  const items = filtered
    ? batch.items.filter((i) => (reviewing ? !i.accepted : !!i.error))
    : batch.items;
  function actions(item: DictationBatchItem) {
    const key = [item.id, item.asset_id, item.sha256].join("/");
    const decide = (accepted: boolean) => {
      if (!busy && item.sha256 && heard === key)
        review({ item_id: item.id, sha256: item.sha256, accepted });
    };
    return (
      <Space>
        {item.asset_id && item.sha256 && (
          <Button
            type="link"
            size="small"
            disabled={busy}
            onClick={() => void preview(item, key)}
          >
            {t(playing === key ? "dictation_stop" : "preview")}
          </Button>
        )}
        {batch.state === "review" && !item.accepted && (
          <>
            <Button
              type="link"
              size="small"
              disabled={busy || heard !== key}
              onClick={() => decide(true)}
            >
              {t("dictation_accept")}
            </Button>
            <Button
              type="link"
              size="small"
              danger
              disabled={busy || heard !== key || item.accepted === false}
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
