import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { ShelfStore } from "../core/index.js";
import { createApp } from "./server.js";
import type { Server } from "node:http";

let server: Server;
let base: string;
let store: ShelfStore;

beforeAll(async () => {
  store = new ShelfStore(":memory:");
  const app = createApp(store);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  store.close();
});

describe("web API", () => {
  it("health check", async () => {
    const res = await fetch(`${base}/api/health`);
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });

  it("creates, reads, searches and deletes an entry", async () => {
    const create = await fetch(`${base}/api/entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "npm test", why: "verify", tags: ["ci"] }),
    });
    expect(create.status).toBe(201);
    const { entry } = await create.json();
    expect(entry.id).toBeGreaterThan(0);

    const get = await fetch(`${base}/api/entries/${entry.id}`);
    expect(get.status).toBe(200);

    const search = await fetch(`${base}/api/search?q=verify`);
    const { results } = await search.json();
    expect(results.length).toBeGreaterThan(0);

    const del = await fetch(`${base}/api/entries/${entry.id}`, { method: "DELETE" });
    expect(del.status).toBe(204);
  });

  it("rejects invalid input", async () => {
    const res = await fetch(`${base}/api/entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "" }),
    });
    expect(res.status).toBe(400);
  });

  it("creates and links a note", async () => {
    const create = await fetch(`${base}/api/entries`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ command: "ls", why: "check files" }),
    });
    const { entry } = await create.json();
    const note = await fetch(`${base}/api/entries/${entry.id}/notes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "context", body: "why" }),
    });
    expect(note.status).toBe(201);
    const list = await fetch(`${base}/api/entries/${entry.id}/notes`);
    const { notes } = await list.json();
    expect(notes.length).toBe(1);
  });
});
