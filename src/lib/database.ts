const DB_NAME = "life-in-space";
const REQUIRED_STORES = [
  "journal-entries",
  "future-folders",
  "future-files",
  "void-folders",
  "void-files",
  "kitchen-inventory",
  "kitchen-recipes",
  "kitchen-grocery",
] as const;

function ensureStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains("journal-entries")) {
    db.createObjectStore("journal-entries", { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains("future-folders")) {
    db.createObjectStore("future-folders", { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains("future-files")) {
    const store = db.createObjectStore("future-files", { keyPath: "id" });
    store.createIndex("folderId", "folderId", { unique: false });
  }
  if (!db.objectStoreNames.contains("void-folders")) {
    db.createObjectStore("void-folders", { keyPath: "id" });
  }
  if (!db.objectStoreNames.contains("kitchen-inventory")) db.createObjectStore("kitchen-inventory", { keyPath: "id" });
  if (!db.objectStoreNames.contains("kitchen-recipes")) db.createObjectStore("kitchen-recipes", { keyPath: "id" });
  if (!db.objectStoreNames.contains("kitchen-grocery")) db.createObjectStore("kitchen-grocery", { keyPath: "id" });
  if (!db.objectStoreNames.contains("void-files")) {
    const store = db.createObjectStore("void-files", { keyPath: "id" });
    store.createIndex("folderId", "folderId", { unique: false });
  }
}

function missingStores(db: IDBDatabase): string[] {
  return REQUIRED_STORES.filter((name) => !db.objectStoreNames.contains(name));
}

function openAtVersion(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined
      ? indexedDB.open(DB_NAME)
      : indexedDB.open(DB_NAME, version);

    request.onupgradeneeded = () => {
      // Create only missing stores. Existing stores and their records are preserved.
      ensureStores(request.result);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open local database."));
    request.onblocked = () => reject(new Error("Local database upgrade is blocked by another LIFE IN SPACE tab. Close other tabs and reload."));
  });
}

/** Opens the shared database and repairs an incomplete schema without deleting records. */
export async function openLifeSpaceDB(): Promise<IDBDatabase> {
  if (!("indexedDB" in window)) {
    throw new Error("IndexedDB is unavailable. Check browser privacy settings or use a standard browser window.");
  }

  // First inspect the actual schema. This also catches databases whose version number
  // was already bumped by an earlier deployment but whose upgrade was incomplete.
  const db = await openAtVersion();
  if (missingStores(db).length === 0) return db;

  const nextVersion = db.version + 1;
  db.close();
  const repaired = await openAtVersion(nextVersion);
  const stillMissing = missingStores(repaired);
  if (stillMissing.length) {
    repaired.close();
    throw new Error(`Local database repair failed. Missing stores: ${stillMissing.join(", ")}`);
  }
  return repaired;
}
