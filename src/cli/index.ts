#!/usr/bin/env node
import { Command } from "commander";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ShelfStore, runAndRecord, rerunEntry } from "../core/index.js";
import { readFileSync, writeFileSync } from "node:fs";

function dbPath(): string {
  if (process.env.SCRIPTSHELF_DB) return process.env.SCRIPTSHELF_DB;
  const dir = join(homedir(), ".scriptshelf");
  mkdirSync(dir, { recursive: true });
  return join(dir, "shelf.db");
}

function openStore(): ShelfStore {
  return new ShelfStore(dbPath());
}

function fmtEntry(e: { id: number; command: string; why: string; project: string | null; pinned: boolean; createdAt: string }): string {
  const pin = e.pinned ? "* " : "  ";
  const proj = e.project ? ` [${e.project}]` : "";
  return `${pin}#${e.id} ${e.command}${proj}\n    why: ${e.why}`;
}

const program = new Command();
program
  .name("scriptshelf")
  .description("Local-first command shelf: remember why each command was run")
  .version("0.1.0");

program
  .command("add")
  .description("Add a command to the shelf")
  .argument("<command>", "the command to record")
  .requiredOption("-w, --why <text>", "why this command was run")
  .option("-p, --project <name>", "project name")
  .option("-t, --tags <tags>", "comma-separated tags")
  .option("--pin", "pin the entry")
  .action((cmd: string, opts: any) => {
    const store = openStore();
    try {
      const entry = store.addEntry({
        command: cmd,
        why: opts.why,
        project: opts.project ?? null,
        pinned: !!opts.pin,
        tags: opts.tags ? opts.tags.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
      });
      console.log(`Added #${entry.id}: ${entry.command}`);
    } finally {
      store.close();
    }
  });

program
  .command("run")
  .description("Run a command, record it and its output")
  .argument("<command>", "the command to run")
  .requiredOption("-w, --why <text>", "why this command was run")
  .option("-p, --project <name>", "project name")
  .option("-t, --tags <tags>", "comma-separated tags")
  .option("--pin", "pin the entry")
  .action(async (cmd: string, opts: any) => {
    const store = openStore();
    try {
      const { entry, output } = await runAndRecord(store, cmd, opts.why, {
        project: opts.project ?? null,
        pinned: !!opts.pin,
        tags: opts.tags ? opts.tags.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
      });
      process.stdout.write(output.stdout);
      if (output.stderr) process.stderr.write(output.stderr);
      console.error(`\n[scriptshelf] recorded #${entry.id} (exit ${output.exitCode}, ${output.durationMs}ms)`);
      if (output.exitCode !== 0) process.exitCode = output.exitCode;
    } finally {
      store.close();
    }
  });

program
  .command("list")
  .description("List shelf entries")
  .option("--pinned", "only pinned entries")
  .option("-n, --limit <n>", "max entries", (v) => parseInt(v, 10))
  .action((opts: any) => {
    const store = openStore();
    try {
      const entries = store.listEntries({ pinnedOnly: !!opts.pinned, limit: opts.limit });
      if (!entries.length) { console.log("(empty shelf)"); return; }
      for (const e of entries) console.log(fmtEntry(e));
    } finally {
      store.close();
    }
  });

program
  .command("search")
  .description("Search commands, reasons, outputs, notes")
  .argument("<query>", "search query")
  .option("-n, --limit <n>", "max results", (v) => parseInt(v, 10), 20)
  .action((query: string, opts: any) => {
    const store = openStore();
    try {
      const results = store.search(query, { limit: opts.limit });
      if (!results.length) { console.log("(no matches)"); return; }
      for (const r of results) {
        console.log(fmtEntry(r.entry));
        console.log(`    score ${r.score.toFixed(1)} via ${r.matchedIn.join(",")}`);
      }
    } finally {
      store.close();
    }
  });

program
  .command("pin")
  .description("Pin or unpin an entry")
  .argument("<id>", "entry id", (v) => parseInt(v, 10))
  .option("--pin", "force pin")
  .option("--unpin", "force unpin")
  .action((id: number, opts: any) => {
    const store = openStore();
    try {
      const existing = store.getEntry(id);
      if (!existing) { console.error(`Entry #${id} not found`); process.exitCode = 1; return; }
      const target = opts.pin ? true : opts.unpin ? false : !existing.pinned;
      const e = store.setPinned(id, target);
      console.log(`${e!.pinned ? "Pinned" : "Unpinned"} #${e!.id}: ${e!.command}`);
    } finally {
      store.close();
    }
  });

program
  .command("rerun")
  .description("Re-run an entry's command and record the new output")
  .argument("<id>", "entry id", (v) => parseInt(v, 10))
  .action(async (id: number) => {
    const store = openStore();
    try {
      const { entry, output } = await rerunEntry(store, id);
      console.log(`Reran #${entry.id}: ${entry.command}`);
      console.log(`  exit ${output.exitCode} in ${output.durationMs}ms`);
      if (output.stdout) console.log(output.stdout.trimEnd());
      if (output.stderr) console.error(output.stderr.trimEnd());
      if (output.exitCode !== 0) process.exitCode = output.exitCode;
    } catch (err: any) {
      console.error(err.message ?? String(err));
      process.exitCode = 1;
    } finally {
      store.close();
    }
  });

program
  .command("show")
  .description("Show an entry with tags, notes and outputs")
  .argument("<id>", "entry id", (v) => parseInt(v, 10))
  .action((id: number) => {
    const store = openStore();
    try {
      const e = store.getEntryWithDetails(id);
      if (!e) { console.error(`Entry #${id} not found`); process.exitCode = 1; return; }
      console.log(fmtEntry(e));
      if (e.tags.length) console.log(`  tags: ${e.tags.map(t => t.name).join(", ")}`);
      for (const n of e.notes) {
        console.log(`  note: ${n.title}`);
        if (n.body) console.log(`    ${n.body.split("\n").join("\n    ")}`);
      }
      for (const o of e.outputs) {
        console.log(`  output (exit ${o.exitCode}, ${o.durationMs ?? "?"}ms):`);
        if (o.stdout) console.log(`    ${o.stdout.trimEnd().split("\n").join("\n    ")}`);
        if (o.stderr) console.log(`    [stderr] ${o.stderr.trimEnd().split("\n").join("\n    ")}`);
      }
    } finally {
      store.close();
    }
  });

const note = program.command("note").description("Manage notes linked to entries");

note
  .command("add")
  .description("Create a markdown note and link it to an entry")
  .argument("<entryId>", "entry id", (v) => parseInt(v, 10))
  .requiredOption("-t, --title <title>", "note title")
  .option("-b, --body <body>", "markdown body", "")
  .action((entryId: number, opts: any) => {
    const store = openStore();
    try {
      if (!store.getEntry(entryId)) { console.error(`Entry #${entryId} not found`); process.exitCode = 1; return; }
      const n = store.addNoteToEntry(entryId, { title: opts.title, body: opts.body });
      console.log(`Added note #${n.id} to entry #${entryId}: ${n.title}`);
    } finally {
      store.close();
    }
  });

note
  .command("list")
  .description("List notes linked to an entry")
  .argument("<entryId>", "entry id", (v) => parseInt(v, 10))
  .action((entryId: number) => {
    const store = openStore();
    try {
      const notes = store.listEntryNotes(entryId);
      if (!notes.length) { console.log("(no notes)"); return; }
      for (const n of notes) console.log(`#${n.id} ${n.title}`);
    } finally {
      store.close();
    }
  });

note
  .command("link")
  .description("Link an existing note to an entry")
  .argument("<entryId>", "entry id", (v) => parseInt(v, 10))
  .argument("<noteId>", "note id", (v) => parseInt(v, 10))
  .action((entryId: number, noteId: number) => {
    const store = openStore();
    try {
      if (!store.linkNote(entryId, noteId)) { console.error("Link failed (entry or note missing)"); process.exitCode = 1; return; }
      console.log(`Linked note #${noteId} to entry #${entryId}`);
    } finally {
      store.close();
    }
  });

note
  .command("unlink")
  .description("Unlink a note from an entry")
  .argument("<entryId>", "entry id", (v) => parseInt(v, 10))
  .argument("<noteId>", "note id", (v) => parseInt(v, 10))
  .action((entryId: number, noteId: number) => {
    const store = openStore();
    try {
      if (!store.unlinkNote(entryId, noteId)) { console.error("Link not found"); process.exitCode = 1; return; }
      console.log(`Unlinked note #${noteId} from entry #${entryId}`);
    } finally {
      store.close();
    }
  });

note
  .command("show")
  .description("Show a note")
  .argument("<noteId>", "note id", (v) => parseInt(v, 10))
  .action((noteId: number) => {
    const store = openStore();
    try {
      const n = store.getNote(noteId);
      if (!n) { console.error(`Note #${noteId} not found`); process.exitCode = 1; return; }
      console.log(`#${n.id} ${n.title}`);
      if (n.body) console.log(n.body);
    } finally {
      store.close();
    }
  });


program
  .command("export")
  .description("Export the shelf as JSON")
  .option("-o, --output <file>", "output file (default: stdout)")
  .action((opts: any) => {
    const store = openStore();
    try {
      const json = JSON.stringify(store.exportShelf(), null, 2);
      if (opts.output) {
        writeFileSync(opts.output, json);
        console.log(`Exported to ${opts.output}`);
      } else {
        console.log(json);
      }
    } finally {
      store.close();
    }
  });

program
  .command("import")
  .description("Import a shelf from a JSON file")
  .argument("<file>", "JSON export file")
  .action((file: string) => {
    const store = openStore();
    try {
      const data = JSON.parse(readFileSync(file, "utf8"));
      const r = store.importShelf(data);
      console.log(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
      if (r.skipped > 0) {
        console.warn(`Skipped ${r.skipped} duplicate ${r.skipped === 1 ? "entry" : "entries"}:`);
        for (const d of r.duplicates) console.warn(`  - ${d}`);
      }
    } catch (err: any) {
      console.error(`Import failed: ${err.message}`);
      process.exitCode = 1;
    } finally {
      store.close();
    }
  });

program.parseAsync(process.argv).catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
