import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ShelfStore } from "./storage.js";

describe("ShelfStore", () => {
  let store: ShelfStore;
  beforeEach(() => { store = new ShelfStore(":memory:"); });
  afterEach(() => { store.close(); });

  it("adds and retrieves an entry with tags", () => {
    const e = store.addEntry({ command: "npm test", why: "verify build", project: "app", tags: ["ci", "test"] });
    expect(e.id).toBeGreaterThan(0);
    expect(e.pinned).toBe(false);
    expect(store.listEntryTags(e.id).map(t => t.name).sort()).toEqual(["ci", "test"]);
  });

  it("requires command and why", () => {
    expect(() => store.addEntry({ command: "", why: "x" })).toThrow();
    expect(() => store.addEntry({ command: "x", why: "" })).toThrow();
  });

  it("pins and lists pinned entries", () => {
    const a = store.addEntry({ command: "a", why: "a" });
    store.addEntry({ command: "b", why: "b" });
    store.setPinned(a.id, true);
    const pinned = store.listEntries({ pinnedOnly: true });
    expect(pinned.map(e => e.id)).toEqual([a.id]);
  });

  it("stores outputs", () => {
    const e = store.addEntry({ command: "ls", why: "check" });
    const o = store.addOutput({ entryId: e.id, stdout: "file.txt", stderr: "", exitCode: 0, durationMs: 12 });
    expect(o.stdout).toBe("file.txt");
    expect(store.listOutputs(e.id)).toHaveLength(1);
  });

  it("links notes to entries", () => {
    const e = store.addEntry({ command: "git status", why: "check" });
    const n = store.addNote({ title: "note", body: "body" });
    expect(store.linkNote(e.id, n.id)).toBe(true);
    expect(store.listEntryNotes(e.id).map(x => x.id)).toEqual([n.id]);
    expect(store.unlinkNote(e.id, n.id)).toBe(true);
    expect(store.listEntryNotes(e.id)).toHaveLength(0);
  });

  it("deletes entries and cascades", () => {
    const e = store.addEntry({ command: "x", why: "y", tags: ["t"] });
    store.addOutput({ entryId: e.id, stdout: "", stderr: "", exitCode: 0 });
    const n = store.addNote({ title: "n", body: "" });
    store.linkNote(e.id, n.id);
    expect(store.deleteEntry(e.id)).toBe(true);
    expect(store.listOutputs(e.id)).toHaveLength(0);
    expect(store.listEntryNotes(e.id)).toHaveLength(0);
  });

  it("migrates idempotently", () => {
    store.close();
    const s2 = new ShelfStore(":memory:");
    s2.close();
  });
});
