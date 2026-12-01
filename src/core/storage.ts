import Database from "better-sqlite3";
import type {
  CommandEntry,
  CommandOutput,
  Note,
  Tag,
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
}
