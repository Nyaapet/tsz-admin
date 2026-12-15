import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import type { NextStudioImage } from "@tsz/types";

export type LocalImage = NextStudioImage & { id: string; size: number };
const mib = 1024 * 1024;

export function isImage(file: File) {
  return (
    file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(file.name)
  );
}
function format(bytes: Uint8Array) {
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => b === bytes[i]))
    return "png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "webp";
  throw new TypeError("image");
}

export function withinLimit(images: { size: number }[]) {
  return (
    images.length <= 8 &&
    images.every((f) => f.size > 0 && f.size <= 10 * mib) &&
    images.reduce((n, f) => n + f.size, 0) <= 16 * mib
  );
}
export async function collectImages(previous: LocalImage[], files: File[]) {
  if (!withinLimit([...previous, ...files])) throw new RangeError();
  const images = await Promise.all(
    files.map(async (file): Promise<LocalImage> => {
      const kind = format(
        new Uint8Array(await file.slice(0, 12).arrayBuffer())
      );
      const data_url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reader.onabort = () => reject(new Error("read"));
        reader.readAsDataURL(file.slice(0, file.size, "image/" + kind));
      });
      return {
        name: file.name.trim().slice(0, 160) || "image." + kind,
        size: file.size,
        id: newWordNodeId(),
        data_url
      };
    })
  );
  return [...previous, ...images];
}

// Bytes stay on this device. The server document contains only per-turn IDs and labels.
const table = "originals";
async function local<T>(
  db: IDBFactory,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => () => T
) {
  return new Promise<T>((resolve, reject) => {
    const open = db.open("tsz-lexicon-studio-images", 1);
    open.onupgradeneeded = () => open.result.createObjectStore(table);
    open.onblocked = open.onerror = () => reject(new Error("image store"));
    open.onsuccess = () => {
      const connection = open.result;
      try {
        const tx = connection.transaction(table, mode);
        const result = fn(tx.objectStore(table));
        tx.oncomplete = () => resolve(result());
        tx.onabort = () => reject(tx.error);
      } catch (err) {
        reject(err);
      } finally {
        connection.close();
      }
    };
  });
}
function scoped(account: string, thread: string) {
  return IDBKeyRange.bound([account, thread], [account, thread, []]);
}
export async function remember(
  account: string,
  thread: string,
  images: LocalImage[],
  db = globalThis.indexedDB
) {
  return local(db, "readwrite", (store) => {
    for (const image of images) store.put(image, [account, thread, image.id]);
    return () => undefined;
  });
}
export async function recall(
  account: string,
  thread: string,
  db = globalThis.indexedDB
) {
  return local(db, "readonly", (store) => {
    const query = store.getAll(scoped(account, thread));
    return () => query.result as LocalImage[];
  });
}
export async function forget(
  account: string,
  thread: string,
  db = globalThis.indexedDB
) {
  return local(db, "readwrite", (store) => {
    store.delete(scoped(account, thread));
    return () => undefined;
  });
}
