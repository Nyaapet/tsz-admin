import { ImageStrip as ThumbnailStrip } from "@nyaapet/ui/admin/controls";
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

  return (
    <ThumbnailStrip
      items={items.map(({ id, name }) => ({
        id,
        name,
        src: originals.find((item) => item.id === id)?.data_url
      }))}
      labels={{
        preview: (name) => t("imagePreview") + " " + name,
        missing: t("missingImage"),
        remove: (name) => t("remove") + " " + name,
        add: (name) => t("cite") + " " + name,
        removeTitle: t("remove"),
        addTitle: t("cite")
      }}
      disabled={disabled}
      onRemove={remove}
      onAdd={
        add
          ? (id) => {
              const image = originals.find((item) => item.id === id);
              if (image) add(image);
            }
          : undefined
      }
      selectedIds={selected?.map((item) => item.id)}
    />
  );
}
