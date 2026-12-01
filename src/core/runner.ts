import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}

export interface RunOptions {
  cwd?: string;
  timeoutMs?: number;
  maxBuffer?: number;
}

/**
 * Run a shell command and capture stdout/stderr/exit code/duration.
 * Never throws for non-zero exit codes; only throws for unexpected errors.
 */
export async function runCommand(command: string, opts: RunOptions = {}): Promise<RunResult> {
  const start = Date.now();
  try {
    const res = await execAsync(command, {
      cwd: opts.cwd,
      timeout: opts.timeoutMs,
      maxBuffer: opts.maxBuffer ?? 10 * 1024 * 1024,
    });
    return { stdout: res.stdout, stderr: res.stderr, exitCode: 0, durationMs: Date.now() - start };
  } catch (err: any) {
    const stdout = typeof err?.stdout === "string" ? err.stdout : "";
    const stderr = typeof err?.stderr === "string" ? err.stderr : (err?.message ?? "");
    const exitCode = typeof err?.code === "number" ? err.code : 1;
    return { stdout, stderr, exitCode, durationMs: Date.now() - start };
  }
}

/**
 * Run a command and record it (with output) in the store.
 * Returns the created entry and the output.
 */
export async function runAndRecord(
  store: { addEntry: (i: any) => any; addOutput: (i: any) => any },
  command: string,
  why: string,
  opts: RunOptions & { project?: string | null; pinned?: boolean; tags?: string[] } = {}
): Promise<{ entry: any; output: any }> {
  const result = await runCommand(command, opts);
  const entry = store.addEntry({
    command,
    why,
    project: opts.project ?? null,
    pinned: opts.pinned ?? false,
    tags: opts.tags ?? [],
  });
  const output = store.addOutput({
    entryId: entry.id,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
  });
  return { entry, output };
}

/**
 * Re-run an existing entry's command and record the new output.
 * Returns the entry and the new output. Throws if the entry is missing.
 */
export async function rerunEntry(
  store: { getEntry: (id: number) => any; addOutput: (i: any) => any },
  id: number,
  opts: RunOptions = {}
): Promise<{ entry: any; output: any }> {
  const entry = store.getEntry(id);
  if (!entry) throw new Error(`entry #${id} not found`);
  const result = await runCommand(entry.command, opts);
  const output = store.addOutput({
    entryId: entry.id,
    stdout: result.stdout,
    stderr: result.stderr,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
  });
  return { entry, output };
}
