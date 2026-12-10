import { generateDataset } from "../seed";
import { MemoryRepository } from "./memory-repository";
import type { Repository } from "./repository";

export type { Repository, LeadQuery, Page } from "./repository";

let repo: Repository | null = null;

/**
 * Returns the app's data repository. For the GitHub Pages build this is the
 * generated sample dataset held in the browser; persistence of edits
 * (IndexedDB) arrives in M2, and an HTTP adapter for AWS later.
 */
export function getRepository(): Repository {
  repo ??= new MemoryRepository(generateDataset());
  return repo;
}
