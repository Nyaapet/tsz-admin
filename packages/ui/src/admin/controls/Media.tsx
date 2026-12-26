import { useState, type ReactNode, type ComponentProps, type Ref } from "react";
import { Plus, Volume2, X } from "lucide-react";
import { Button } from "../display";
import { Modal, Tooltip } from "../overlays";
import { useAdminDisabled } from "../context";
import "./media.css";

/** 调用方负责音源、权限与播放生命周期。 */
export function AudioPlayButton({
  label,
  hint,
  onPlay,
  ...button
}: Omit<
  ComponentProps<typeof Button>,
  | "onPlay"
  | "onClick"
  | "icon"
  | "children"
  | "href"
  | "htmlType"
  | "aria-label"
> & {
  label: string;
  hint?: ReactNode;
  onPlay: () => void;
}) {
  const control = (
    <Button
      {...button}
      icon={<Volume2 />}
      aria-label={label}
      onClick={onPlay}
    />
  );
  return hint ? <Tooltip title={hint}>{control}</Tooltip> : control;
}

/** 仅移交本地文件。读入、格式校验和上传由宿主控制。 */
export function FilePicker({
  ref,
  onFiles,
  accept,
  multiple,
  disabled,
  "aria-label": label
}: {
  ref?: Ref<HTMLInputElement>;
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const blocked = useAdminDisabled() || disabled;
  return (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label={label}
      accept={accept}
      disabled={blocked}
      multiple={multiple}
      onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (!blocked && files.length) onFiles(files);
      }}
    />
  );
}

export function FileDropZone({
  className,
  hint,
  disabled,
  children,
  onFiles
}: {
  className?: string;
  hint: ReactNode;
  disabled?: boolean;
  children: ReactNode;
  onFiles: (files: File[], source: "drop" | "paste") => void;
}) {
  const [dragging, setDragging] = useState(false);
  const blocked = useAdminDisabled() || disabled;
  return (
    <div
      className={["ui-file-drop", className].filter(Boolean).join(" ")}
      data-dragging={dragging && !blocked}
      onDragLeave={(e) => {
        if (!(
          e.relatedTarget instanceof Node &&
          e.currentTarget.contains(e.relatedTarget)
        ))
          setDragging(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(!blocked);
        }
      }}
      onDrop={(e) => {
        setDragging(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (!blocked) onFiles(Array.from(e.dataTransfer.files), "drop");
      }}
      onPaste={(e) => {
        if (!e.clipboardData.files.length) return;
        e.preventDefault();
        if (!blocked) onFiles(Array.from(e.clipboardData.files), "paste");
      }}
    >
      {dragging && !blocked && <div className="studio-drop">{hint}</div>}
      {children}
    </div>
  );
}

type Thumbnail = { id: string; name: string; src?: string };
export function ImageStrip({
  items,
  onRemove,
  onAdd,
  selectedIds,
  disabled,
  labels = {}
}: {
  items: readonly Thumbnail[];
  onRemove?: (id: string) => void;
  onAdd?: (id: string) => void;
  selectedIds?: readonly string[];
  disabled?: boolean;
  labels?: {
    preview?: (name: string) => string;
    missing?: string;
    remove?: (name: string) => string;
    add?: (name: string) => string;
    removeTitle?: string;
    addTitle?: string;
  };
}) {
  const [id, preview] = useState<string>();
  const current = items.find((item) => item.id === id);
  if (!items.length) return null;
  return (
    <div className="studio-pictures">
      {items.map(({ id, name, src }) =>
        src ? (
          <div className="studio-picture" key={id}>
            <Button
              type="text"
              aria-label={labels.preview?.(name) ?? "预览" + name}
              title={name}
              onClick={() => preview(id)}
            >
              <img src={src} loading="lazy" alt={name} />
            </Button>
            {onRemove ? (
              <Button
                size="small"
                title={labels.removeTitle ?? "移除"}
                aria-label={labels.remove?.(name) ?? "移除" + name}
                icon={<X />}
                disabled={disabled}
                onClick={() => onRemove(id)}
              />
            ) : onAdd && !selectedIds?.includes(id) ? (
              <Button
                size="small"
                title={labels.addTitle ?? "添加"}
                aria-label={labels.add?.(name) ?? "添加" + name}
                icon={<Plus />}
                disabled={disabled}
                onClick={() => onAdd(id)}
              />
            ) : null}
          </div>
        ) : (
          <span key={id} className="studio-missing-picture">
            {name} · {labels.missing ?? "图片不可用"}
          </span>
        )
      )}
      {current?.src && (
        <Modal
          open
          width={960}
          title={current.name}
          onCancel={() => preview(undefined)}
          footer={null}
        >
          <img
            className="studio-picture-preview"
            src={current.src}
            alt={current.name}
          />
        </Modal>
      )}
    </div>
  );
}
