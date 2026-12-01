import { describe, it, expect } from "vitest";
import { ShelfStore } from "./storage.js";

describe("export/import", () => {
  it("round-trips entries with tags, outputs and notes", () => {
    const a = new ShelfStore(":memory:");
    const e = a.addEntry({ command: "npm test", why: "check", project: "demo", pinned: true, tags: ["ci", "test"] });
    a.addOutput({ entryId: e.id, stdout: "ok", stderr: "", exitCode: 0, durationMs: 12 });
    a.addNoteToEntry(e.id, { title: "note", body: "body" });
    const data = a.exportShelf();
    expect(data.version).toBe(1);
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0].tags).toEqual(["ci", "test"]);
    expect(data.entries[0].outputs).toHaveLength(1);
    expect(data.entries[0].notes).toHaveLength(1);

    const b = new ShelfStore(":memory:");
    const r = b.importShelf(data);
    expect(r).toEqual({ entries: 1, notes: 1, outputs: 1, skipped: 0, duplicates: [] });
    const entries = b.listEntries({});
    expect(entries).toHaveLength(1);
    expect(entries[0].command).toBe("npm test");
    expect(entries[0].pinned).toBe(true);
    const detail = b.getEntryWithDetails(entries[0].id)!;
    expect(detail.tags.map(t => t.name).sort()).toEqual(["ci", "test"]);
    expect(detail.outputs[0].stdout).toBe("ok");
    expect(detail.notes[0].title).toBe("note");
    a.close(); b.close();
  });

  it("dedupes on re-import by content hash", () => {
    const a = new ShelfStore(":memory:");
    a.addEntry({ command: "npm test", why: "check", project: "demo", tags: ["ci"] });
    const data = a.exportShelf();
    const b = new ShelfStore(":memory:");
    const r1 = b.importShelf(data);
    expect(r1.entries).toBe(1);
    const r2 = b.importShelf(data);
    expect(r2.entries).toBe(0);
    expect(r2.skipped).toBe(1);
    expect(r2.duplicates[0]).toContain("npm test");
    expect(b.listEntries({})).toHaveLength(1);
    a.close(); b.close();
  });

  it("rejects invalid import data", () => {
    const s = new ShelfStore(":memory:");
    expect(() => s.importShelf({} as any)).toThrow();
    s.close();
  });
});
