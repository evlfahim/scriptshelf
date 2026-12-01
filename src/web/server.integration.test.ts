import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../../dist/web/server.js", import.meta.url));

let proc: ChildProcess;
let base: string;
let dir: string;
let port: number;

async function waitForHealth(timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error("server did not become healthy");
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "scriptshelf-web-"));
  port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, [SERVER], {
    env: { ...process.env, SCRIPTSHELF_DB: join(dir, "shelf.db"), PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForHealth();
}, 30000);

afterAll(async () => {
  proc?.kill("SIGTERM");
  await new Promise(r => setTimeout(r, 300));
  rmSync(dir, { recursive: true, force: true });
});

describe("web server integration", () => {
  it("serves the UI and static assets", async () => {
    const html = await fetch(`${base}/`);
    expect(html.status).toBe(200);
    expect(await html.text()).toContain("<");
    const js = await fetch(`${base}/app.js`);
    expect(js.status).toBe(200);
  });

  it("full entry lifecycle over HTTP", async () => {
    const create = await fetch(`${base}/api/entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "npm test", why: "verify build", tags: "ci,test", project: "demo" }),
    });
    expect(create.status).toBe(201);
    const { entry } = await create.json();
    expect(entry.id).toBeGreaterThan(0);

    const out = await fetch(`${base}/api/entries/${entry.id}/outputs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ stdout: "ok", stderr: "", exitCode: 0, durationMs: 5 }),
    });
    expect(out.status).toBe(201);

    const note = await fetch(`${base}/api/notes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "checklist", body: "- tests pass" }),
    });
    expect(note.status).toBe(201);
    const { note: noteObj } = await note.json();

    const link = await fetch(`${base}/api/entries/${entry.id}/notes/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ noteId: noteObj.id }),
    });
    expect(link.status).toBe(200);

    const detail = await fetch(`${base}/api/entries/${entry.id}`);
    const { entry: detailEntry } = await detail.json();
    expect(detailEntry.outputs).toHaveLength(1);
    expect(detailEntry.notes).toHaveLength(1);

    const search = await fetch(`${base}/api/search?q=verify`);
    const { results } = await search.json();
    expect(results.some((r: any) => r.entry.id === entry.id)).toBe(true);

    const patch = await fetch(`${base}/api/entries/${entry.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pinned: true }),
    });
    expect(patch.status).toBe(200);
    expect((await patch.json()).entry.pinned).toBe(true);

    const del = await fetch(`${base}/api/entries/${entry.id}`, { method: "DELETE" });
    expect(del.status).toBe(204);
  });

  it("export and import over HTTP", async () => {
    await fetch(`${base}/api/entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "echo backup", why: "backup test" }),
    });
    const exp = await fetch(`${base}/api/export`);
    expect(exp.status).toBe(200);
    const data = await exp.json();
    expect(data.version).toBe(1);
    expect(data.entries.length).toBeGreaterThan(0);

    const imp = await fetch(`${base}/api/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    expect(imp.status).toBe(200);
    const r = await imp.json();
    // Re-importing the same export dedupes: entries added may be 0, duplicates > 0
    expect(r.entries + r.duplicates.length).toBeGreaterThan(0);
    expect(r.duplicates.length).toBeGreaterThan(0);
  });
});
