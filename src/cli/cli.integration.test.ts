import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../../dist/cli/index.js", import.meta.url));

let dir: string;
let env: NodeJS.ProcessEnv;

function run(args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "scriptshelf-cli-"));
  env = { SCRIPTSHELF_DB: join(dir, "shelf.db") };
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("CLI integration", () => {
  it("add -> list -> show -> pin -> search -> note -> export/import", { timeout: 30000 }, () => {
    const add = run(["add", "echo hello", "-w", "test reason", "-t", "demo,test", "--pin"]);
    expect(add.status).toBe(0);
    expect(add.stdout).toMatch(/Added #1/);

    const list = run(["list"]);
    expect(list.status).toBe(0);
    expect(list.stdout).toContain("echo hello");
    expect(list.stdout).toContain("test reason");

    const pinned = run(["list", "--pinned"]);
    expect(pinned.stdout).toContain("echo hello");

    const show = run(["show", "1"]);
    expect(show.status).toBe(0);
    expect(show.stdout).toContain("tags: demo, test");

    const search = run(["search", "test reason"]);
    expect(search.status).toBe(0);
    expect(search.stdout).toContain("echo hello");

    const note = run(["note", "add", "1", "-t", "my note", "-b", "body text"]);
    expect(note.status).toBe(0);
    expect(note.stdout).toMatch(/Added note #1/);

    const noteList = run(["note", "list", "1"]);
    expect(noteList.stdout).toContain("my note");

    const show2 = run(["show", "1"]);
    expect(show2.stdout).toContain("my note");

    const exp = run(["export", "-o", join(dir, "backup.json")]);
    expect(exp.status).toBe(0);
    const backup = JSON.parse(readFileSync(join(dir, "backup.json"), "utf8"));
    expect(backup.entries).toHaveLength(1);
    expect(backup.entries[0].notes).toHaveLength(1);

    // import into a fresh db
    const dir2 = mkdtempSync(join(tmpdir(), "scriptshelf-cli-import-"));
    try {
      const imp = spawnSync(process.execPath, [CLI, "import", join(dir, "backup.json")], {
        env: { ...process.env, SCRIPTSHELF_DB: join(dir2, "shelf.db") },
        encoding: "utf8",
      });
      expect(imp.status).toBe(0);
      expect(imp.stdout).toContain("Imported 1 entries");
    } finally {
      rmSync(dir2, { recursive: true, force: true });
    }
  });

  it("run records output and exit code", () => {
    const r = run(["run", "echo hi", "-w", "check run"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("hi");
    expect(r.stderr).toContain("recorded #1");

    const show = run(["show", "1"]);
    expect(show.stdout).toContain("output (exit 0");
    expect(show.stdout).toContain("hi");
  });

  it("run propagates non-zero exit code", () => {
    const r = run(["run", "exit 3", "-w", "check exit"]);
    expect(r.status).toBe(3);
  });

  it("pin/unpin and show missing entry fail cleanly", () => {
    run(["add", "echo x", "-w", "why"]);
    const toggled = run(["pin", "1"]);
    expect(toggled.status).toBe(0);
    expect(toggled.stdout).toMatch(/Pinned|Unpinned/);
    const unpin = run(["pin", "1", "--unpin"]);
    expect(unpin.status).toBe(0);
    expect(unpin.stdout).toContain("Unpinned");
    const missing = run(["show", "999"]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("not found");
  });

  it("export to stdout prints valid JSON", () => {
    run(["add", "echo y", "-w", "why"]);
    const out = run(["export"]);
    expect(out.status).toBe(0);
    const data = JSON.parse(out.stdout);
    expect(data.version).toBe(1);
    expect(data.entries).toHaveLength(1);
  });
});
