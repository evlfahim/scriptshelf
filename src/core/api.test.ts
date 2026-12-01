import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ShelfStore } from "./storage.js";

describe("core API", () => {
  let store: ShelfStore;
  beforeEach(() => { store = new ShelfStore(":memory:"); });
  afterEach(() => { store.close(); });

  it("add/list/get entries", () => {
    const e = store.addEntry({ command: "npm test", why: "verify", project: "app", tags: ["ci"] });
    expect(store.getEntry(e.id)?.command).toBe("npm test");
    expect(store.listEntries()).toHaveLength(1);
    expect(store.listEntries({ limit: 1 })).toHaveLength(1);
  });

  it("pin toggles and pinnedOnly filters", () => {
    const a = store.addEntry({ command: "a", why: "a" });
    store.addEntry({ command: "b", why: "b" });
    store.setPinned(a.id, true);
    expect(store.listEntries({ pinnedOnly: true }).map(e => e.id)).toEqual([a.id]);
    store.setPinned(a.id, false);
    expect(store.listEntries({ pinnedOnly: true })).toHaveLength(0);
  });

  it("search finds by command, why, tags, notes, output", () => {
    const e = store.addEntry({ command: "npm run build", why: "ship it", tags: ["release"] });
    store.addOutput({ entryId: e.id, stdout: "compiled successfully", stderr: "", exitCode: 0 });
    const n = store.addNote({ title: "release checklist", body: "verify build" });
    store.linkNote(e.id, n.id);
    expect(store.search("build")[0].entry.id).toBe(e.id);
    expect(store.search("ship")[0].entry.id).toBe(e.id);
    expect(store.search("release")[0].entry.id).toBe(e.id);
    expect(store.search("checklist")[0].entry.id).toBe(e.id);
    expect(store.search("compiled")[0].entry.id).toBe(e.id);
    expect(store.search("nonexistent")).toHaveLength(0);
    expect(store.search("")).toHaveLength(0);
  });

  it("search ranks command matches above note matches", () => {
    const cmd = store.addEntry({ command: "deploy", why: "x" });
    const note = store.addEntry({ command: "other", why: "x" });
    const n = store.addNote({ title: "deploy", body: "" });
    store.linkNote(note.id, n.id);
    const res = store.search("deploy");
    expect(res[0].entry.id).toBe(cmd.id);
  });

  it("getEntryWithDetails returns tags, notes, outputs", () => {
    const e = store.addEntry({ command: "ls", why: "check", tags: ["t1"] });
    store.addOutput({ entryId: e.id, stdout: "out", stderr: "", exitCode: 0 });
    const n = store.addNote({ title: "n", body: "b" });
    store.linkNote(e.id, n.id);
    const d = store.getEntryWithDetails(e.id)!;
    expect(d.tags.map(t => t.name)).toEqual(["t1"]);
    expect(d.notes.map(x => x.id)).toEqual([n.id]);
    expect(d.outputs).toHaveLength(1);
    expect(store.getEntryWithDetails(9999)).toBeNull();
  });

  it("link-output and link-note roundtrip", () => {
    const e = store.addEntry({ command: "x", why: "y" });
    const o = store.addOutput({ entryId: e.id, stdout: "s", stderr: "e", exitCode: 1, durationMs: 5 });
    expect(store.listOutputs(e.id)[0].id).toBe(o.id);
    const n = store.addNote({ title: "t", body: "b" });
    expect(store.linkNote(e.id, n.id)).toBe(true);
    expect(store.linkNote(e.id, n.id)).toBe(true); // idempotent
    expect(store.linkNote(9999, n.id)).toBe(false);
  });
});

describe("note linking", () => {
  let store: ShelfStore;
  beforeEach(() => { store = new ShelfStore(":memory:"); });
  afterEach(() => { store.close(); });

  it("addNoteToEntry creates and links a note", () => {
    const e = store.addEntry({ command: "x", why: "y" });
    const n = store.addNoteToEntry(e.id, { title: "t", body: "b" });
    expect(store.listEntryNotes(e.id).map(x => x.id)).toEqual([n.id]);
  });

  it("addNoteToEntry throws for missing entry", () => {
    expect(() => store.addNoteToEntry(999, { title: "t", body: "" })).toThrow();
  });

  it("linkNote is idempotent", () => {
    const e = store.addEntry({ command: "x", why: "y" });
    const n = store.addNote({ title: "t", body: "" });
    expect(store.linkNote(e.id, n.id)).toBe(true);
    expect(store.linkNote(e.id, n.id)).toBe(true);
    expect(store.listEntryNotes(e.id)).toHaveLength(1);
  });

  it("linkNote returns false for missing entry/note", () => {
    const e = store.addEntry({ command: "x", why: "y" });
    expect(store.linkNote(e.id, 999)).toBe(false);
    expect(store.linkNote(999, 1)).toBe(false);
  });
});
