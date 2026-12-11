import { Dataset } from "../types";

/** Bump when the dataset shape or the sample data changes; older saved data is then regenerated. */
export const DATA_VERSION = 4;

export interface StoredDataset {
  version: number;
  savedAt: string;
  data: Dataset;
}

/** Where the browser build keeps its data between visits. */
export interface DatasetStore {
  load(): Promise<StoredDataset | null>;
  save(value: StoredDataset): Promise<void>;
  clear(): Promise<void>;
}

const DB = "leadify";
const STORE = "kv";
const KEY = "dataset";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      }),
  );
}

/** Stores the whole dataset as one IndexedDB record. */
export class IndexedDbStore implements DatasetStore {
  load() {
    return run<StoredDataset | undefined>("readonly", (s) => s.get(KEY)).then((v) => v ?? null);
  }
  save(value: StoredDataset) {
    return run("readwrite", (s) => s.put(value, KEY)).then(() => undefined);
  }
  clear() {
    return run("readwrite", (s) => s.delete(KEY)).then(() => undefined);
  }
}

/** For tests, and browsers where IndexedDB is unavailable. */
export class MemoryStore implements DatasetStore {
  value: StoredDataset | null = null;
  async load() {
    return this.value ? structuredClone(this.value) : null;
  }
  async save(value: StoredDataset) {
    this.value = structuredClone(value);
  }
  async clear() {
    this.value = null;
  }
}

/** Returns saved data if it is the current version and valid, otherwise null. */
export function readStored(stored: StoredDataset | null): Dataset | null {
  if (!stored || stored.version !== DATA_VERSION) return null;
  const parsed = Dataset.safeParse(stored.data);
  return parsed.success ? parsed.data : null;
}
