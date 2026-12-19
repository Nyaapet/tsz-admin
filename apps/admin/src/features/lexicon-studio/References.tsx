import { clipStudioText } from "./text";
import { ImageStrip } from "./ImageStrip";
import { collectImages, isImage, type LocalImage } from "./images";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from "react";
import { Button, Alert, Space } from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { FileText, Plus, X, BookmarkPlus } from "lucide-react";
import { accepts, type Reference } from "./model";
import type { EntryStatus } from "./useEntryStatus";
import { entryLabel, type EntryTarget } from "./entryStatus";
import { EntryRow } from "./StatusControls";
import { EntrySource } from "./EntrySource";
import { extract, fileTypes } from "./extract";
import { useStudioT } from "./messages";

type Props = {
  importDocument?: (file: File) => void;
  fileInput: RefObject<HTMLInputElement | null>;
  images: LocalImage[];
  setImages: (next: LocalImage[]) => void;
  references: Reference[];
  library?: Reference[];
  status?: EntryStatus;
  change: (next: Reference[], entry?: EntryTarget, edited?: number) => void;
  pin?: (value: Reference) => void;
  disabled: boolean;
  preview: boolean;
  omitPhotos: boolean;
  pinned: boolean;
  children: (attach: ReactNode, reading: boolean) => ReactNode;
};
export function References({
  importDocument,
  fileInput: input,
  images,
  setImages,
  references,
  status,
  library,
  change,
  pin,
  disabled,
  preview,
  omitPhotos,
  pinned,
  children
}: Props) {
  const t = useStudioT();

  const [reading, setReading] = useState(false);
  const [issue, setIssue] = useState<"badFile" | "imageLimit" | "limit">();
  const currentRead = useRef<symbol | undefined>(undefined);
  useEffect(
    () => () => {
      currentRead.current = undefined;
    },
    []
  );
  const [entry, setEntry] = useState<EntryTarget>();
  const [pending, setPending] = useState<Reference[]>([]);
  const [index, setIndex] = useState<number>();
  const current = pending[0];
  const merged =
    index === undefined
      ? [...references, ...pending]
      : references.map((r, i) => (i === index && current ? current : r));
  const valid = accepts(merged);
  const close = () => {
    setPending([]);
    setEntry(undefined);
    setIndex(undefined);
  };
  async function add(files: File[], dropped = false) {
    if (
      disabled ||
      reading ||
      currentRead.current ||
      pending.length ||
      !files.length
    )
      return;
    const only = files.length === 1 ? files[0] : undefined;
    if (
      only &&
      importDocument &&
      (/\.pages$/i.test(only.name) || (dropped && /\.docx$/i.test(only.name)))
    ) {
      importDocument(only);
      return;
    }
    const token = Symbol();
    currentRead.current = token;
    setIssue(undefined);
    setReading(true);
    const pictures = files.filter(isImage);
    const docs = files.filter((f) => !isImage(f));
    try {
      if (docs.length + references.length > 8) {
        setIssue("limit");
        return;
      }
      let combined = images;
      if (pictures.length) {
        try {
          combined = await collectImages(images, pictures);
        } catch {
          if (currentRead.current === token) setIssue("imageLimit");
          return;
        }
      }
      const next: Reference[] = [];
      for (const file of docs)
        next.push({
          name: clipStudioText(file.name, 160),
          text: await extract(file)
        });
      if (currentRead.current !== token) return;
      if (pictures.length) setImages(combined);
      setPending(next);
    } catch {
      if (currentRead.current === token) setIssue("badFile");
    } finally {
      if (currentRead.current === token) {
        currentRead.current = undefined;
        setReading(false);
      }
    }
  }
  const [page, setPage] = useState(0);
  const item = pending[page];
  const entryExcerpt = !!entry || !!(item && entryLabel(item.name));
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="studio-composer"
      data-dragging={dragging}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }
      }}
      onDrop={(e) => {
        setDragging(false);
        if (e.dataTransfer.files.length) {
          e.preventDefault();
          void add([...e.dataTransfer.files], true);
        }
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault();
          void add([...e.clipboardData.files]);
        }
      }}
    >
      {dragging && <div className="studio-drop">{t("attachmentHint")}</div>}
      <input
        ref={input}
        type="file"
        accept={importDocument ? fileTypes + ",.pages" : fileTypes}
        multiple
        hidden
        onChange={(e) => {
          void add([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {issue && (
        <Alert
          type="error"
          title={t(issue)}
          description={issue === "badFile" ? t("limit") : undefined}
          action={
            <Button onClick={() => input.current?.click()}>{t("retry")}</Button>
          }
        />
      )}
      {reading && <div role="status">{t("reading")}</div>}
      {images.length > 0 && (
        <div className="studio-upload">
          <ImageStrip
            items={images}
            originals={images}
            disabled={disabled || reading}
            remove={(id) => setImages(images.filter((p) => p.id !== id))}
          />
          <div className="studio-image-note" title={images[0]?.name}>
            {images.length === 1 && (
              <strong>
                {/^[a-f0-9-]{16,}/i.test(images[0]!.name)
                  ? t("sourceImage", { count: 1 })
                  : images[0]!.name}
              </strong>
            )}
            <span>
              {t(
                omitPhotos
                  ? "noImages"
                  : preview
                    ? "trialMode"
                    : pinned
                      ? "photoPinned"
                      : "photoOnce"
              )}
            </span>
          </div>
        </div>
      )}
      {(references.length > 0 || status?.showFocus) && (
        <div className="studio-refs" aria-label={t("source")}>
          {status?.showFocus && (
            <EntryRow
              status={status}
              disabled={disabled || reading}
              remove={status.clearFocus}
            />
          )}
          {references.map((ref, i) => {
            const edit = () => {
              setIndex(i);
              setPage(0);
              setPending([ref]);
            };
            const save =
              !pin ||
              library?.some((r) => r.text === ref.text && ref.name === r.name)
                ? undefined
                : () => pin(ref);
            const remove = () => change(references.filter((_, j) => i !== j));
            if (status && (status.targetOf(ref) || entryLabel(ref.name)))
              return (
                <EntryRow
                  key={i}
                  reference={ref}
                  status={status}
                  disabled={disabled || reading}
                  edit={edit}
                  pin={save}
                  remove={remove}
                />
              );
            return (
              <div className="studio-file" key={i}>
                <Button
                  type="text"
                  size="small"
                  disabled={disabled || reading}
                  icon={<FileText />}
                  onClick={edit}
                >
                  {ref.name}
                </Button>
                {save && (
                  <Button
                    size="small"
                    type="text"
                    disabled={disabled}
                    title={t("pin")}
                    aria-label={t("pin") + " " + ref.name}
                    icon={<BookmarkPlus />}
                    onClick={save}
                  />
                )}
                <Button
                  type="text"
                  size="small"
                  disabled={disabled || reading}
                  aria-label={t("remove") + " " + ref.name}
                  icon={<X />}
                  onClick={remove}
                />
              </div>
            );
          })}
        </div>
      )}
      {children(
        <>
          <Button
            type="text"
            disabled={
              reading ||
              disabled ||
              (references.length >= 8 && images.length >= 8)
            }
            aria-label={t("attach")}
            title={t("attach")}
            icon={<Plus />}
            className="studio-attach"
            onClick={() => {
              setPage(0);
              input.current?.click();
            }}
          />
          {status && (
            <EntrySource
              linkedIds={status.linkedIds}
              disabled={disabled || reading || references.length >= 8}
              choose={(r, row) => {
                setEntry(row);
                setPage(0);
                setPending([r]);
              }}
            />
          )}
        </>,
        reading || pending.length > 0
      )}
      <Modal
        open={!!current}
        width={640}
        title={t("review")}
        onCancel={() => {
          close();
          setPage(0);
        }}
        onOk={() => {
          if (valid) {
            change(
              merged.map((r) =>
                references.includes(r)
                  ? r
                  : { name: r.name.trim(), text: r.text.trim() }
              ),
              entry,
              index
            );
            close();
            setPage(0);
          }
        }}
        okText={t("confirm")}
        cancelText={t("cancel")}
        okButtonProps={{ disabled: !valid }}
      >
        {item && (
          <Space direction="vertical" className="studio-ref-review">
            <div>{t(entryExcerpt ? "entryNote" : "sourceNote")}</div>
            {pending.length > 1 && (
              <Space wrap>
                {pending.map((ref, i) => (
                  <Button
                    disabled={i === page}
                    key={i}
                    onClick={() => setPage(i)}
                  >
                    {ref.name}
                  </Button>
                ))}
              </Space>
            )}
            <strong>
              {item.name} · {item.text.length} / 12000
            </strong>
            <Input.TextArea
              aria-label={t("review")}
              value={item.text}
              rows={12}
              onChange={(e) =>
                setPending(
                  pending.map((r, i) =>
                    i === page ? { ...r, text: e.target.value } : r
                  )
                )
              }
            />
            {(!entryExcerpt || !valid) && <div role="status">{t("limit")}</div>}
          </Space>
        )}
      </Modal>
    </div>
  );
}
