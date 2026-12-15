export async function studioStorage<T>(
  db: IDBFactory,
  table: "drafts" | "originals" | "backups",
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => () => T
) {
  return new Promise<T>((resolve, reject) => {
    const open = db.open(
      table === "originals"
        ? "tsz-lexicon-studio-images"
        : "tsz-lexicon-studio-" + table + "-v1",
      1
    );
    open.onupgradeneeded = () => open.result.createObjectStore(table);
    open.onblocked = open.onerror = () => reject(new Error("studio store"));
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
