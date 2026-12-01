import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ShelfStore, rerunEntry } from "../core/index.js";
import type { NewCommandEntry, NewNote, NewOutput } from "../core/index.js";

export function defaultDbPath(): string {
  if (process.env.SCRIPTSHELF_DB) return process.env.SCRIPTSHELF_DB;
  const dir = join(homedir(), ".scriptshelf");
  mkdirSync(dir, { recursive: true });
  return join(dir, "shelf.db");
}

function parseTags(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).map(s => s.trim()).filter(Boolean);
  if (typeof v === "string") return v.split(",").map(s => s.trim()).filter(Boolean);
  return [];
}

export function createApp(store: ShelfStore): Express {
  const app = express();
  app.use(express.json({ limit: "5mb" }));

  // static UI
  const publicDir = join(dirname(fileURLToPath(import.meta.url)), "public");
  app.use(express.static(publicDir));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "scriptshelf" });
  });

  // --- entries ---
  app.get("/api/entries", (req, res) => {
    const pinnedOnly = req.query.pinned === "true" || req.query.pinned === "1";
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const entries = store.listEntries({ pinnedOnly, limit: limit && limit > 0 ? limit : undefined });
    res.json({ entries });
  });

  app.post("/api/entries", (req, res) => {
    const b = req.body ?? {};
    if (!b.command?.trim()) return res.status(400).json({ error: "command is required" });
    if (!b.why?.trim()) return res.status(400).json({ error: "why is required" });
    const input: NewCommandEntry = {
      command: b.command,
      why: b.why,
      project: b.project ?? null,
      pinned: !!b.pinned,
      tags: parseTags(b.tags),
    };
    const entry = store.addEntry(input);
    res.status(201).json({ entry: store.getEntryWithDetails(entry.id) });
  });

  app.get("/api/entries/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    const detail = store.getEntryWithDetails(id);
    if (!detail) return res.status(404).json({ error: "entry not found" });
    res.json({ entry: detail });
  });

  app.patch("/api/entries/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    const existing = store.getEntry(id);
    if (!existing) return res.status(404).json({ error: "entry not found" });
    const b = req.body ?? {};
    if (typeof b.pinned === "boolean") store.setPinned(id, b.pinned);
    if (b.tags !== undefined) store.setEntryTags(id, parseTags(b.tags));
    res.json({ entry: store.getEntryWithDetails(id) });
  });

  app.delete("/api/entries/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.deleteEntry(id)) return res.status(404).json({ error: "entry not found" });
    res.status(204).end();
  });

  // --- rerun ---
  app.post("/api/entries/:id/rerun", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    try {
      const { entry, output } = await rerunEntry(store, id);
      res.json({ entry: store.getEntryWithDetails(id), output });
    } catch (err: any) {
      res.status(500).json({ error: err?.message ?? "rerun failed" });
    }
  });

  // --- search ---
  app.get("/api/search", (req, res) => {
    const q = String(req.query.q ?? "");
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const results = store.search(q, { limit: limit && limit > 0 ? limit : undefined });
    res.json({ results });
  });

  // --- outputs ---
  app.get("/api/entries/:id/outputs", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    res.json({ outputs: store.listOutputs(id) });
  });

  app.post("/api/entries/:id/outputs", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    const b = req.body ?? {};
    const input: NewOutput = {
      entryId: id,
      stdout: String(b.stdout ?? ""),
      stderr: String(b.stderr ?? ""),
      exitCode: b.exitCode === null || b.exitCode === undefined ? null : Number(b.exitCode),
      durationMs: b.durationMs === null || b.durationMs === undefined ? null : Number(b.durationMs),
    };
    const output = store.addOutput(input);
    res.status(201).json({ output });
  });

  // --- notes ---
  app.get("/api/notes", (_req, res) => {
    res.json({ notes: store.listNotes() });
  });

  app.post("/api/notes", (req, res) => {
    const b = req.body ?? {};
    if (!b.title?.trim()) return res.status(400).json({ error: "title is required" });
    const note = store.addNote({ title: b.title, body: b.body ?? "" });
    res.status(201).json({ note });
  });

  app.get("/api/notes/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    const note = store.getNote(id);
    if (!note) return res.status(404).json({ error: "note not found" });
    res.json({ note });
  });

  app.patch("/api/notes/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    const b = req.body ?? {};
    const note = store.updateNote(id, { title: b.title, body: b.body });
    if (!note) return res.status(404).json({ error: "note not found" });
    res.json({ note });
  });

  app.delete("/api/notes/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.deleteNote(id)) return res.status(404).json({ error: "note not found" });
    res.status(204).end();
  });

  // --- entry <-> note links ---
  app.get("/api/entries/:id/notes", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    res.json({ notes: store.listEntryNotes(id) });
  });

  app.post("/api/entries/:id/notes", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    const b = req.body ?? {};
    if (!b.title?.trim()) return res.status(400).json({ error: "title is required" });
    const note = store.addNoteToEntry(id, { title: b.title, body: b.body ?? "" });
    res.status(201).json({ note });
  });

  app.post("/api/entries/:id/notes/link", (req, res) => {
    const id = Number(req.params.id);
    const noteId = Number(req.body?.noteId);
    if (!Number.isInteger(id) || !Number.isInteger(noteId)) return res.status(400).json({ error: "invalid id" });
    if (!store.getEntry(id)) return res.status(404).json({ error: "entry not found" });
    if (!store.linkNote(id, noteId)) return res.status(404).json({ error: "note not found" });
    res.json({ notes: store.listEntryNotes(id) });
  });

  app.delete("/api/entries/:id/notes/:noteId", (req, res) => {
    const id = Number(req.params.id);
    const noteId = Number(req.params.noteId);
    if (!Number.isInteger(id) || !Number.isInteger(noteId)) return res.status(400).json({ error: "invalid id" });
    if (!store.unlinkNote(id, noteId)) return res.status(404).json({ error: "link not found" });
    res.status(204).end();
  });


  // --- export/import ---
  app.get("/api/export", (_req, res) => {
    res.json(store.exportShelf());
  });

  app.post("/api/import", (req, res) => {
    try {
      const r = store.importShelf(req.body ?? {});
      res.json(r);
    } catch (err: any) {
      res.status(400).json({ error: err?.message ?? "invalid import" });
    }
  });

  // SPA fallback (must be after API routes)
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(join(publicDir, "index.html"));
  });

  // error handler (must be last)
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err?.status ?? 400;
    res.status(status).json({ error: err?.message ?? "bad request" });
  });

  return app;
}

export function startServer(port: number = Number(process.env.PORT ?? 3737)) {
  const store = new ShelfStore(defaultDbPath());
  const app = createApp(store);
  const server = app.listen(port, () => {
    console.log(`ScriptShelf web listening on http://127.0.0.1:${port}`);
  });
  const shutdown = () => {
    server.close(() => {
      store.close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  return server;
}

// run directly
const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) startServer();
