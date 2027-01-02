import { useRef, useState, type ReactNode } from "react";
import { SearchIcon } from "lucide-react";
import {
  Button,
  EmptyState,
  Spin,
  Typography
} from "@nyaapet/ui/admin/display";
import { Checkbox, Input, Segmented } from "@nyaapet/ui/admin/forms";
import { Table, type TableColumnsType } from "@nyaapet/ui/admin/table";
import type { VoiceOption } from "@nyaapet/tsz-frontend-core/voice/types";
import { useVoiceEditorTranslation } from "../i18n";
import "./formVoiceDirectory.css";

type GenderFilter = "all" | "female" | "male" | "neutral";

type DirectoryRow =
  | { key: string; kind: "voice"; voice: VoiceOption }
  | { key: string; kind: "reason"; message: string };

export function FormVoiceDirectory({
  side,
  voices,
  loading,
  readOnly,
  isChecked,
  isSelected,
  inherited,
  onToggle,
  onClear,
  issue,
  preview
}: {
  side: { key: "uk" | "us"; label: string };
  voices: VoiceOption[];
  loading: boolean;
  readOnly: boolean;
  isChecked: (voice: VoiceOption) => boolean;
  isSelected: (voice: VoiceOption) => boolean;
  inherited: boolean;
  onToggle: (voice: VoiceOption) => void;
  onClear: () => void;
  issue: (voice: VoiceOption) => string | undefined;
  preview: (voice: VoiceOption) => ReactNode;
}) {
  const { t } = useVoiceEditorTranslation();
  const [kind, setKind] = useState<GenderFilter>("all");
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = useRef<HTMLDivElement>(null);
  const [showBlocked, setShowBlocked] = useState(false);
  // 从继承转为独立配音时，保持刚才的目录顺序，避免勾选框移出鼠标位置。
  const [pinned, setPinned] = useState<ReadonlySet<string>>(() => new Set());
  const leading = inherited
    ? new Set(voices.filter(isSelected).map((v) => v.id))
    : pinned;
  const matches = voices.filter(
    (v) =>
      (kind === "all" || v.gender === kind) &&
      [v.displayName, v.label, v.providerVoiceId, v.id].some((value) =>
        value?.toLowerCase().includes(q)
      )
  );
  const blocked = matches.filter((v) => issue(v) && !isSelected(v));
  const showAll = showBlocked || !!q;
  // 同一原因只说明一次，已在使用的旧音色仍保留逐条移除提示。
  function blockedReason(voice: VoiceOption) {
    return voice.supportsPhoneme === false
      ? issue(voice)
      : t("catalog_locale", { p0: side.key === "uk" ? "en-GB" : "en-US" });
  }
  const groups = new Map<string, VoiceOption[]>();
  if (showAll) {
    for (const v of blocked) {
      const message = blockedReason(v);
      if (!message) continue;
      const group = groups.get(message) ?? [];
      group.push(v);
      groups.set(message, group);
    }
  }
  const visible = matches.filter((v) => !issue(v) || isSelected(v));
  if (leading.size)
    visible.sort(
      (a, b) => Number(leading.has(b.id)) - Number(leading.has(a.id))
    );

  const filters: GenderFilter[] = ["all", "female", "male"];
  if (voices.some((v) => v.gender === "neutral")) filters.push("neutral");
  const labels = {
    all: t("catalog_all"),
    male: t("male"),
    female: t("female"),
    neutral: t("catalog_neutral")
  };
  function renderVoice(v: VoiceOption) {
    const title = v.displayName ?? v.label,
      checked = isChecked(v),
      reason = issue(v);
    return (
      <div className="dir-voice-content">
        <Checkbox
          checked={checked}
          aria-label={t("select", { p0: title })}
          disabled={readOnly || (!!reason && !isSelected(v))}
          onChange={() => {
            if (inherited) setPinned(leading);
            onToggle(v);
          }}
        >
          <span className="dir-name" title={title}>
            <span>
              {title.split(":")[0]}
              {inherited && isSelected(v) && (
                <small className="dir-current">{t("catalog_inherited")}</small>
              )}
            </span>
            {title.includes(":") && (
              <small>{title.slice(title.indexOf(":") + 1)}</small>
            )}
          </span>
        </Checkbox>
        {reason && isSelected(v) && (
          <small className="dir-row-reason">{reason}</small>
        )}
      </div>
    );
  }
  const tableRows: DirectoryRow[] = [
    ...visible.map((voice) => ({
      key: `voice:${voice.id}`,
      kind: "voice" as const,
      voice
    })),
    ...(showAll
      ? Array.from(groups).flatMap(([message, rows]) => [
          { key: `reason:${message}`, kind: "reason" as const, message },
          ...rows.map((voice) => ({
            key: `voice:${voice.id}`,
            kind: "voice" as const,
            voice
          }))
        ])
      : [])
  ];
  const columns: TableColumnsType<DirectoryRow> = [
    {
      key: "voice",
      title: t("voice"),
      width: "42%",
      onCell: (row) =>
        row.kind === "reason"
          ? { colSpan: 4, className: "dir-reason-cell" }
          : { className: "dir-voice-cell" },
      render: (_, row) =>
        row.kind === "reason" ? row.message : renderVoice(row.voice)
    },
    {
      key: "gender",
      title: t("catalog_gender"),
      width: 66,
      onCell: (row) => (row.kind === "reason" ? { colSpan: 0 } : {}),
      render: (_, row) =>
        row.kind === "reason" ? null : labels[row.voice.gender ?? "neutral"]
    },
    {
      key: "id",
      title: t("catalog_id"),
      width: "calc(58% - 118px)",
      onCell: (row) => (row.kind === "reason" ? { colSpan: 0 } : {}),
      render: (_, row) => {
        if (row.kind === "reason") return null;
        const vid = row.voice.providerVoiceId ?? row.voice.id;
        return (
          <Typography.Text
            className="dir-id"
            title={vid}
            copyable={{ text: vid }}
          >
            <span>{vid}</span>
          </Typography.Text>
        );
      }
    },
    {
      key: "listen",
      title: t("audition"),
      width: 52,
      align: "center",
      onCell: (row) => (row.kind === "reason" ? { colSpan: 0 } : {}),
      render: (_, row) =>
        row.kind === "reason" ? null : (
          <span className="dir-listen">{preview(row.voice)}</span>
        )
    }
  ];
  return (
    <section
      role="group"
      aria-label={side.label + " " + t("full_voice_catalogue")}
      className="form-voice-directory"
      data-side={side.key}
    >
      <div className="dir-filter">
        <Input
          type="search"
          aria-label={t("catalog_search")}
          prefix={<SearchIcon size={15} aria-hidden />}
          placeholder={t("catalog_search")}
          value={search}
          allowClear
          onChange={(e) => setSearch(e.target.value)}
        />
        <Segmented<GenderFilter>
          aria-label={t("catalog_filter")}
          value={kind}
          onChange={setKind}
          options={filters.map((value) => ({ value, label: labels[value] }))}
        />
      </div>
      <div ref={list} className="dir-list" key={JSON.stringify([kind, q])}>
        {loading && !voices.length ? (
          <Spin size="small" aria-label={t("loading_voice_catalogue")} />
        ) : !matches.length ? (
          <EmptyState
            description={t(
              voices.length ? "no_matching_voices" : "no_voices_available"
            )}
          >
            {voices.length > 0 && (
              <Button
                type="link"
                onClick={() => {
                  setSearch("");
                  setKind("all");
                }}
              >
                {t("catalog_reset")}
              </Button>
            )}
          </EmptyState>
        ) : tableRows.length ? (
          <Table<DirectoryRow>
            className="dir-table"
            columns={columns}
            dataSource={tableRows}
            pagination={false}
            rowKey={(row) => row.key}
            rowClassName={(row) =>
              row.kind === "reason"
                ? "dir-reason-row"
                : isChecked(row.voice)
                  ? "ui-table-row-active dir-row-active"
                  : ""
            }
            tableLayout="fixed"
          />
        ) : null}
      </div>
      <div className="dir-footer">
        {blocked.length > 0 && !q && (
          <Button
            className="dir-blocked"
            type="text"
            size="small"
            aria-expanded={showBlocked}
            onClick={() => {
              setShowBlocked(!showBlocked);
              requestAnimationFrame(() => {
                const box = list.current;
                if (!box) return;
                const row = box.querySelector<HTMLElement>(".dir-reason-row");
                box.scrollTop = row
                  ? box.scrollTop +
                    row.getBoundingClientRect().top -
                    box.getBoundingClientRect().top
                  : 0;
              });
            }}
          >
            {t("catalog_blocked", { p0: blocked.length })}
          </Button>
        )}
        {!readOnly && voices.some(isChecked) && (
          <Button
            className="dir-remove"
            size="small"
            type="link"
            onClick={onClear}
          >
            {t("catalog_clear")}
          </Button>
        )}
      </div>
    </section>
  );
}
