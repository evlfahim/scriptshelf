export const CORE_VERSION = "0.1.0";

export interface ShelfInfo {
  name: string;
  version: string;
}

export function getShelfInfo(): ShelfInfo {
  return { name: "scriptshelf", version: CORE_VERSION };
}

export * from "./types.js";
export { ShelfStore } from "./storage.js";
export type { SearchResult, ShelfExport } from "./storage.js";
export { runCommand, runAndRecord, rerunEntry } from "./runner.js";
export type { RunResult, RunOptions } from "./runner.js";
