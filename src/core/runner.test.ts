import { describe, it, expect, afterEach } from "vitest";
import { ShelfStore } from "./storage.js";
import { runCommand, runAndRecord } from "./runner.js";

describe("runCommand", () => {
  it("captures stdout and exit code 0", async () => {
    const r = await runCommand("echo hello");
    expect(r.stdout.trim()).toBe("hello");
    expect(r.exitCode).toBe(0);
    expect(r.durationMs).toBeGreaterThanOrEqual(0);
  });

  it("captures non-zero exit code and stderr", async () => {
    const r = await runCommand("echo oops >&2; exit 3");
    expect(r.exitCode).toBe(3);
    expect(r.stderr).toContain("oops");
  });

  it("records output via runAndRecord", async () => {
    const store = new ShelfStore(":memory:");
    try {
      const { entry, output } = await runAndRecord(store, "echo recorded", "test");
      expect(output.entryId).toBe(entry.id);
      expect(output.stdout.trim()).toBe("recorded");
      expect(output.exitCode).toBe(0);
      const d = store.getEntryWithDetails(entry.id)!;
      expect(d.outputs).toHaveLength(1);
    } finally {
      store.close();
    }
  });
});
