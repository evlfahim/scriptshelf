#!/usr/bin/env node
import { Command } from "commander";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ShelfStore } from "../core/index.js";

const execAsync = promisify(exec);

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
    const start = Date.now();
    let stdout = "", stderr = "", exitCode = 0;
    try {
      const res = await execAsync(cmd, { maxBuffer: 10 * 1024 * 1024 });
      stdout = res.stdout; stderr = res.stderr;
    } catch (err: any) {
      stdout = err.stdout ?? ""; stderr = err.stderr ?? "";
      exitCode = typeof err.code === "number" ? err.code : 1;
    }
    const durationMs = Date.now() - start;
    try {
      const entry = store.addEntry({
        command: cmd,
        why: opts.why,
        project: opts.project ?? null,
        pinned: !!opts.pin,
        tags: opts.tags ? opts.tags.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
      });
      store.addOutput({ entryId: entry.id, stdout, stderr, exitCode, durationMs });
      process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);
      console.error(`\n[scriptshelf] recorded #${entry.id} (exit ${exitCode}, ${durationMs}ms)`);
      if (exitCode !== 0) process.exitCode = exitCode;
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
  .option("--unpin", "unpin instead of pin")
  .action((id: number, opts: any) => {
    const store = openStore();
    try {
      const e = store.setPinned(id, !opts.unpin);
      if (!e) { console.error(`Entry #${id} not found`); process.exitCode = 1; return; }
      console.log(`${e.pinned ? "Pinned" : "Unpinned"} #${e.id}: ${e.command}`);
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

program.parseAsync(process.argv).catch((err) => {
  console.error(err.message ?? err);
  process.exitCode = 1;
});
