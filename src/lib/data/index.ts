import { generateDataset } from "../seed";
import { MemoryRepository } from "./memory-repository";
import type { Repository } from "./repository";

export type { Repository, LeadQuery, Page } from "./repository";
export { ScopedRepository } from "./scoped-repository";

let repo: Repository | null = null;

/**
 * The reference time the sample data was generated for: the start of the
 * current hour, so due dates and "overdue" stay realistic whatever day the
 * demo is opened. The seed is fixed, so the people and records are the same.
 */
export const dataNow = (() => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  return d;
})();

/**
 * The unscoped data repository. For the GitHub Pages build this is the
 * generated sample dataset held in the browser; persistence of edits
 * (IndexedDB) arrives in M2, and an HTTP adapter for AWS later.
 * Screens should use the scoped repository from the session instead.
 */
export function getRepository(): Repository {
  repo ??= new MemoryRepository(generateDataset({ now: dataNow }));
  return repo;
}
