import { useState } from "react";
import { Button } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { X, Plus } from "lucide-react";
import { useStudioT } from "./messages";
import type { LocalImage } from "./images";

type Label = Pick<LocalImage, "id" | "name">;
export function ImageStrip({
  items,
  originals,
  selected,
  remove,
  add,
  disabled
}: {
  items: Label[];
  originals: LocalImage[];
  selected?: LocalImage[];
  remove?: (id: string) => void;
  add?: (image: LocalImage) => void;
  disabled?: boolean;
}) {
  const t = useStudioT();
  const [preview, setPreview] = useState<LocalImage>();
  if (!items.length) return null;
  return (
    <div className="studio-pictures">
      {items.map(({ id, name }) => {
        const image = originals.find((p) => p.id === id);
        if (!image)
          return (
            <span key={id} className="studio-missing-picture">
              {name} · {t("missingImage")}
            </span>
          );
        const referenced = selected?.some((p) => p.id === id);
        return (
          <div className="studio-picture" key={id}>
            <Button
              type="text"
              aria-label={t("imagePreview") + " " + name}
              title={name}
              onClick={() => setPreview(image)}
            >
              <img src={image.data_url} alt={name} loading="lazy" />
            </Button>
            {remove && (
              <Button
                size="small"
                aria-label={t("remove") + " " + name}
                title={t("remove")}
                icon={<X />}
                disabled={disabled}
                onClick={() => remove(id)}
              />
            )}
            {add && !referenced && (
              <Button
                size="small"
                title={t("cite")}
                aria-label={t("cite") + " " + name}
                icon={<Plus />}
                disabled={disabled}
                onClick={() => add(image)}
              />
            )}
          </div>
        );
      })}
      {preview && (
        <Modal
          open
          width={960}
          title={preview.name}
          onCancel={() => setPreview(undefined)}
          footer={null}
        >
          <img
            className="studio-picture-preview"
            src={preview.data_url}
            alt={preview.name}
          />
        </Modal>
      )}
    </div>
  );
}
