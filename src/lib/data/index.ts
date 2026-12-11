import { generateDataset } from "../seed";
import { MemoryRepository } from "./memory-repository";
import type { Repository } from "./repository";
import { DATA_VERSION, IndexedDbStore, MemoryStore, readStored, type DatasetStore } from "./store";

export type { Repository, LeadQuery, Page, DuplicateMatch, BulkLeadPatch, SavedViewInput, AssignResult } from "./repository";
export { PermissionError, NotFoundError } from "./repository";
export { ScopedRepository } from "./scoped-repository";

/**
 * The reference time new sample data is generated for: the start of the
 * current hour, so due dates and "overdue" look realistic. The seed is fixed,
 * so the people and records are the same each time.
 */
function sampleNow() {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  return d;
}

/** Changes made in the same tick are saved once; pending saves are also flushed when the page is hidden. */
const SAVE_DELAY_MS = 0;

function createStore(): DatasetStore {
  return typeof indexedDB === "undefined" ? new MemoryStore() : new IndexedDbStore();
}

/**
 * Loads saved data from the store, or generates sample data, and saves every
 * change back (debounced). Exported for tests.
 */
export async function openRepository(store: DatasetStore): Promise<MemoryRepository> {
  let data = null;
  try {
    data = readStored(await store.load());
  } catch (e) {
    console.warn("Couldn't read saved data; starting from sample data", e);
  }
  const fresh = !data;
  data ??= generateDataset({ now: sampleNow() });
  const repo = new MemoryRepository(data);
  // Engagement fades with time, so bring scores up to date for today.
  if (!fresh) repo.recalculateScores();

  let timer: ReturnType<typeof setTimeout> | null = null;
  let saving: Promise<void> = Promise.resolve();
  let pending = 0;
  // Marks the page while changes are still being written, so tests (and anything
  // else that reloads the page) can wait for the data to be safe.
  const mark = () => {
    if (typeof document !== "undefined") document.documentElement.toggleAttribute("data-saving", pending > 0 || timer !== null);
  };
  const save = () => {
    timer = null;
    pending++;
    // Chain saves so an older snapshot can never finish after a newer one.
    saving = saving
      .then(() =>
        store.save({ version: DATA_VERSION, savedAt: new Date().toISOString(), data: repo.snapshot() }).catch((e) => {
          console.warn("Couldn't save data in this browser", e);
        }),
      )
      .finally(() => {
        pending--;
        mark();
      });
    mark();
    return saving;
  };
  repo.subscribe(() => {
    if (!timer) timer = setTimeout(save, SAVE_DELAY_MS);
    mark();
  });
  if (typeof window !== "undefined") {
    const flush = () => {
      if (timer) {
        clearTimeout(timer);
        save();
      }
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  }
  if (fresh) await save();
  return repo;
}

let store: DatasetStore | null = null;
let loading: Promise<Repository> | null = null;

/**
 * The unscoped data repository for this browser. Screens should use the
 * scoped repository from the session instead.
 */
export function loadRepository(): Promise<Repository> {
  store ??= createStore();
  loading ??= openRepository(store);
  return loading;
}

/** Deletes this browser's saved data and regenerates the sample data. */
export async function resetDemoData(): Promise<void> {
  store ??= createStore();
  await store.clear();
  loading = null;
}
