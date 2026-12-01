import { describe, it, expect, afterEach } from "vitest";
import { ShelfStore } from "./storage.js";
import { rerunEntry } from "./runner.js";

describe("rerunEntry", () => {
  let store: ShelfStore;
  afterEach(() => store?.close());

  it("re-runs an entry and records a new output", async () => {
    store = new ShelfStore(":memory:");
    const e = store.addEntry({ command: "echo rerun-ok", why: "test" });
    const { entry, output } = await rerunEntry(store, e.id);
    expect(entry.id).toBe(e.id);
    expect(output.entryId).toBe(e.id);
    expect(output.stdout.trim()).toBe("rerun-ok");
    expect(output.exitCode).toBe(0);
    expect(store.listOutputs(e.id)).toHaveLength(1);
  });

  it("throws for missing entry", async () => {
    store = new ShelfStore(":memory:");
    await expect(rerunEntry(store, 999)).rejects.toThrow(/not found/);
  });
});
