import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import type {
  CommandEntry,
  CommandOutput,
  Note,
  Tag,
  EntryWithDetails,
  NewCommandEntry,
  NewOutput,
  NewNote,
} from "./types.js";

interface Migration {
  version: number;
  up: (db: Database.Database) => void;
}

const migrations: Migration[] = [
  {
    version: 1,
    up: (db) => {
      db.exec(`
        CREATE TABLE entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          command TEXT NOT NULL,
          why TEXT NOT NULL,
          project TEXT,
          pinned INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE outputs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          stdout TEXT NOT NULL DEFAULT '',
          stderr TEXT NOT NULL DEFAULT '',
          exit_code INTEGER,
          duration_ms INTEGER,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE notes (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          body TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE tags (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE
        );
        CREATE TABLE entry_tags (
          entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (entry_id, tag_id)
        );
        CREATE TABLE entry_notes (
          entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
          note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
          PRIMARY KEY (entry_id, note_id)
        );
        CREATE INDEX idx_outputs_entry ON outputs(entry_id);
        CREATE INDEX idx_entry_tags_tag ON entry_tags(tag_id);
        CREATE INDEX idx_entry_notes_note ON entry_notes(note_id);
      `);
    },
  },
];

function rowToEntry(r: any): CommandEntry {
  return {
    id: r.id,
    command: r.command,
    why: r.why,
    project: r.project ?? null,
    pinned: !!r.pinned,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToOutput(r: any): CommandOutput {
  return {
    id: r.id,
    entryId: r.entry_id,
    stdout: r.stdout,
    stderr: r.stderr,
    exitCode: r.exit_code ?? null,
    durationMs: r.duration_ms ?? null,
    createdAt: r.created_at,
  };
}

function rowToNote(r: any): Note {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToTag(r: any): Tag {
  return { id: r.id, name: r.name };
}



function contentHash(e: { command: string; why: string; project?: string | null; tags?: string[] }): string {
  const key = JSON.stringify({
    command: e.command.trim(),
    why: e.why.trim(),
    project: e.project ?? null,
    tags: [...(e.tags ?? [])].map(t => t.trim().toLowerCase()).filter(Boolean).sort(),
  });
  return createHash("sha256").update(key).digest("hex");
}

export interface SearchResult {
  entry: CommandEntry;
  score: number;
  matchedIn: string[];
}

function fuzzyScore(query: string, text: string): number {
  if (!text) return 0;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (t === q) return 100;
  if (t.includes(q)) return 80 + (q.length / t.length) * 10;
  let qi = 0;
  let streak = 0;
  let best = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      streak++;
      best = Math.max(best, streak);
      qi++;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return 0;
  return 20 + best * 5;
}

export class ShelfStore {
  private db: Database.Database;

  constructor(path: string = ":memory:") {
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    const applied = new Set(
      (this.db.prepare("SELECT version FROM schema_migrations").all() as any[]).map((r) => r.version)
    );
    for (const m of migrations) {
      if (applied.has(m.version)) continue;
      const tx = this.db.transaction(() => {
        m.up(this.db);
        this.db.prepare("INSERT INTO schema_migrations(version) VALUES (?)").run(m.version);
      });
      tx();
    }
  }

  close(): void {
    this.db.close();
  }

  // --- entries ---
  addEntry(input: NewCommandEntry): CommandEntry {
    if (!input.command?.trim()) throw new Error("command is required");
    if (!input.why?.trim()) throw new Error("why is required");
    const tx = this.db.transaction(() => {
      const info = this.db
        .prepare("INSERT INTO entries(command, why, project, pinned) VALUES (?, ?, ?, ?)")
        .run(input.command.trim(), input.why.trim(), input.project ?? null, input.pinned ? 1 : 0);
      const id = Number(info.lastInsertRowid);
      if (input.tags?.length) this.setEntryTags(id, input.tags);
      return id;
    });
    const id = tx();
    return this.getEntry(id)!;
  }

  getEntry(id: number): CommandEntry | null {
    const row = this.db.prepare("SELECT * FROM entries WHERE id = ?").get(id);
    return row ? rowToEntry(row) : null;
  }

  listEntries(opts: { pinnedOnly?: boolean; limit?: number } = {}): CommandEntry[] {
    const where: string[] = [];
    const params: any[] = [];
    if (opts.pinnedOnly) where.push("pinned = 1");
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const limitSql = opts.limit ? "LIMIT ?" : "";
    if (opts.limit) params.push(opts.limit);
    const rows = this.db
      .prepare(`SELECT * FROM entries ${whereSql} ORDER BY pinned DESC, id DESC ${limitSql}`)
      .all(...params);
    return (rows as any[]).map(rowToEntry);
  }

  setPinned(id: number, pinned: boolean): CommandEntry | null {
    const res = this.db
      .prepare("UPDATE entries SET pinned = ?, updated_at = datetime('now') WHERE id = ?")
      .run(pinned ? 1 : 0, id);
    if (res.changes === 0) return null;
    return this.getEntry(id);
  }

  deleteEntry(id: number): boolean {
    return this.db.prepare("DELETE FROM entries WHERE id = ?").run(id).changes > 0;
  }

  // --- outputs ---
  addOutput(input: NewOutput): CommandOutput {
    const info = this.db
      .prepare(
        "INSERT INTO outputs(entry_id, stdout, stderr, exit_code, duration_ms) VALUES (?, ?, ?, ?, ?)"
      )
      .run(input.entryId, input.stdout, input.stderr, input.exitCode, input.durationMs ?? null);
    const row = this.db.prepare("SELECT * FROM outputs WHERE id = ?").get(Number(info.lastInsertRowid));
    return rowToOutput(row);
  }

  listOutputs(entryId: number): CommandOutput[] {
    const rows = this.db
      .prepare("SELECT * FROM outputs WHERE entry_id = ? ORDER BY id DESC")
      .all(entryId);
    return (rows as any[]).map(rowToOutput);
  }

  // --- notes ---
  addNote(input: NewNote): Note {
    if (!input.title?.trim()) throw new Error("title is required");
    const info = this.db
      .prepare("INSERT INTO notes(title, body) VALUES (?, ?)")
      .run(input.title.trim(), input.body ?? "");
    const row = this.db.prepare("SELECT * FROM notes WHERE id = ?").get(Number(info.lastInsertRowid));
    return rowToNote(row);
  }

  getNote(id: number): Note | null {
    const row = this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id);
    return row ? rowToNote(row) : null;
  }

  listNotes(): Note[] {
    const rows = this.db.prepare("SELECT * FROM notes ORDER BY id DESC").all();
    return (rows as any[]).map(rowToNote);
  }

  updateNote(id: number, input: Partial<NewNote>): Note | null {
    const existing = this.getNote(id);
    if (!existing) return null;
    const title = input.title?.trim() ?? existing.title;
    const body = input.body ?? existing.body;
    this.db
      .prepare("UPDATE notes SET title = ?, body = ?, updated_at = datetime('now') WHERE id = ?")
      .run(title, body, id);
    return this.getNote(id);
  }

  deleteNote(id: number): boolean {
    return this.db.prepare("DELETE FROM notes WHERE id = ?").run(id).changes > 0;
  }

  // --- tags ---
  private getOrCreateTag(name: string): number {
    const clean = name.trim().toLowerCase();
    const existing = this.db.prepare("SELECT id FROM tags WHERE name = ?").get(clean) as any;
    if (existing) return existing.id;
    const info = this.db.prepare("INSERT INTO tags(name) VALUES (?)").run(clean);
    return Number(info.lastInsertRowid);
  }

  setEntryTags(entryId: number, names: string[]): Tag[] {
    const tx = this.db.transaction(() => {
      this.db.prepare("DELETE FROM entry_tags WHERE entry_id = ?").run(entryId);
      for (const n of names) {
        if (!n?.trim()) continue;
        const tagId = this.getOrCreateTag(n);
        this.db.prepare("INSERT OR IGNORE INTO entry_tags(entry_id, tag_id) VALUES (?, ?)").run(entryId, tagId);
      }
    });
    tx();
    return this.listEntryTags(entryId);
  }

  listEntryTags(entryId: number): Tag[] {
    const rows = this.db
      .prepare(
        "SELECT t.* FROM tags t JOIN entry_tags et ON et.tag_id = t.id WHERE et.entry_id = ? ORDER BY t.name"
      )
      .all(entryId);
    return (rows as any[]).map(rowToTag);
  }

  // --- entry <-> note links ---
  addNoteToEntry(entryId: number, input: NewNote): Note {
    if (!this.getEntry(entryId)) throw new Error(`entry #${entryId} not found`);
    const note = this.addNote(input);
    this.linkNote(entryId, note.id);
    return note;
  }


  linkNote(entryId: number, noteId: number): boolean {
    if (!this.getEntry(entryId) || !this.getNote(noteId)) return false;
    const res = this.db
      .prepare("INSERT OR IGNORE INTO entry_notes(entry_id, note_id) VALUES (?, ?)")
      .run(entryId, noteId);
    return res.changes > 0 || !!this.db
      .prepare("SELECT 1 FROM entry_notes WHERE entry_id = ? AND note_id = ?")
      .get(entryId, noteId);
  }

  unlinkNote(entryId: number, noteId: number): boolean {
    return this.db
      .prepare("DELETE FROM entry_notes WHERE entry_id = ? AND note_id = ?")
      .run(entryId, noteId).changes > 0;
  }

  listEntryNotes(entryId: number): Note[] {
    const rows = this.db
      .prepare(
        "SELECT n.* FROM notes n JOIN entry_notes en ON en.note_id = n.id WHERE en.entry_id = ? ORDER BY n.id DESC"
      )
      .all(entryId);
    return (rows as any[]).map(rowToNote);
  }

  // --- search ---
  search(query: string, opts: { limit?: number } = {}): SearchResult[] {
    const q = query.trim();
    if (!q) return [];
    const entries = this.listEntries({ limit: 500 });
    const results: SearchResult[] = [];
    for (const e of entries) {
      const tags = this.listEntryTags(e.id).map(t => t.name).join(" ");
      const notes = this.listEntryNotes(e.id).map(n => `${n.title} ${n.body}`).join(" ");
      const outputs = this.listOutputs(e.id).map(o => `${o.stdout} ${o.stderr}`).join(" ");
      const matchedIn: string[] = [];
      let score = 0;
      const fields: [string, string][] = [
        ["command", e.command],
        ["why", e.why],
        ["project", e.project ?? ""],
        ["tags", tags],
        ["notes", notes],
        ["output", outputs],
      ];
      for (const [name, text] of fields) {
        const s = fuzzyScore(q, text);
        if (s > 0) {
          matchedIn.push(name);
          score += s * (name === "command" ? 1.5 : name === "why" ? 1.2 : 1);
        }
      }
      if (score > 0) results.push({ entry: e, score, matchedIn });
    }
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, opts.limit ?? 50);
  }

  getEntryWithDetails(id: number): EntryWithDetails | null {
    const e = this.getEntry(id);
    if (!e) return null;
    return {
      ...e,
      tags: this.listEntryTags(id),
      notes: this.listEntryNotes(id),
      outputs: this.listOutputs(id),
    };
  }

  // --- export/import ---
  exportShelf(): ShelfExport {
    const entries = this.listEntries({});
    return {
      version: EXPORT_VERSION,
      exportedAt: new Date().toISOString(),
      entries: entries.map((e) => ({
        command: e.command,
        why: e.why,
        project: e.project,
        pinned: e.pinned,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
        tags: this.listEntryTags(e.id).map((t) => t.name),
        outputs: this.listOutputs(e.id).map((o) => ({
          stdout: o.stdout,
          stderr: o.stderr,
          exitCode: o.exitCode,
          durationMs: o.durationMs,
          createdAt: o.createdAt,
        })),
        notes: this.listEntryNotes(e.id).map((n) => ({
          title: n.title,
          body: n.body,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        })),
      })),
    };
  }

  entryHash(e: { command: string; why: string; project?: string | null; tags?: string[] }): string {
    return contentHash(e);
  }

  private findEntryByHash(hash: string): CommandEntry | null {
    for (const e of this.listEntries({})) {
      const tags = this.listEntryTags(e.id).map(t => t.name);
      if (contentHash({ command: e.command, why: e.why, project: e.project, tags }) === hash) return e;
    }
    return null;
  }

  importShelf(data: ShelfExport): { entries: number; notes: number; outputs: number; skipped: number; duplicates: string[] } {
    if (!data || !Array.isArray(data.entries)) throw new Error("invalid export: missing entries array");
    let entries = 0, notes = 0, outputs = 0, skipped = 0;
    const duplicates: string[] = [];
    const tx = this.db.transaction(() => {
      for (const e of data.entries) {
        if (!e?.command?.trim() || !e?.why?.trim()) continue;
        const hash = contentHash({ command: e.command, why: e.why, project: e.project ?? null, tags: e.tags ?? [] });
        const existing = this.findEntryByHash(hash);
        if (existing) {
          skipped++;
          duplicates.push(`"${e.command.trim()}" (why: "${e.why.trim()}") matches existing entry #${existing.id}`);
          continue;
        }
        const entry = this.addEntry({
          command: e.command,
          why: e.why,
          project: e.project ?? null,
          pinned: !!e.pinned,
          tags: e.tags ?? [],
        });
        entries++;
        for (const o of e.outputs ?? []) {
          this.addOutput({
            entryId: entry.id,
            stdout: o.stdout ?? "",
            stderr: o.stderr ?? "",
            exitCode: o.exitCode ?? null,
            durationMs: o.durationMs ?? null,
          });
          outputs++;
        }
        for (const n of e.notes ?? []) {
          if (!n?.title?.trim()) continue;
          this.addNoteToEntry(entry.id, { title: n.title, body: n.body ?? "" });
          notes++;
        }
      }
    });
    tx();
    return { entries, notes, outputs, skipped, duplicates };
  }
}

export interface ShelfExport {
  version: number;
  exportedAt: string;
  entries: Array<{
    command: string;
    why: string;
    project: string | null;
    pinned: boolean;
    createdAt: string;
    updatedAt: string;
    tags: string[];
    outputs: Array<{
      stdout: string;
      stderr: string;
      exitCode: number | null;
      durationMs: number | null;
      createdAt: string;
    }>;
    notes: Array<{ title: string; body: string; createdAt: string; updatedAt: string }>;
  }>;
}

const EXPORT_VERSION = 1;
