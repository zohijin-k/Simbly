export async function workspaceStorage<T>(value?: T): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("simbly-phase1", 1);
    opening.onupgradeneeded = () =>
      opening.result.createObjectStore("workspace");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(
        "workspace",
        value === undefined ? "readonly" : "readwrite",
      );
      const request =
        value === undefined
          ? tx.objectStore("workspace").get("active")
          : tx.objectStore("workspace").put(value, "active");
      tx.oncomplete = () => {
        const result = request.result;
        db.close();
        resolve(value === undefined ? result : undefined);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
