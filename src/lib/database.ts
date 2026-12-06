const DB_NAME = "life-in-space";
const DB_VERSION = 4;

export function openLifeSpaceDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is unavailable. Check browser privacy settings or use a standard browser window."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("journal-entries")) db.createObjectStore("journal-entries", { keyPath: "id" });
      if (!db.objectStoreNames.contains("future-folders")) db.createObjectStore("future-folders", { keyPath: "id" });
      if (!db.objectStoreNames.contains("future-files")) {
        const store = db.createObjectStore("future-files", { keyPath: "id" });
        store.createIndex("folderId", "folderId", { unique: false });
      }
      if (!db.objectStoreNames.contains("void-folders")) db.createObjectStore("void-folders", { keyPath: "id" });
      if (!db.objectStoreNames.contains("void-files")) {
        const store = db.createObjectStore("void-files", { keyPath: "id" });
        store.createIndex("folderId", "folderId", { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open local database."));
    request.onblocked = () => reject(new Error("Local database upgrade is blocked by another open LIFE IN SPACE tab. Close other tabs and reload."));
  });
}
