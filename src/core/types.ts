export interface CommandEntry {
  id: number;
  command: string;
  why: string;
  project: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommandOutput {
  id: number;
  entryId: number;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number | null;
  createdAt: string;
}

export interface Note {
  id: number;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: number;
  name: string;
}

export interface EntryWithDetails extends CommandEntry {
  tags: Tag[];
  notes: Note[];
  outputs: CommandOutput[];
}

export interface NewCommandEntry {
  command: string;
  why: string;
  project?: string | null;
  pinned?: boolean;
  tags?: string[];
}

export interface NewOutput {
  entryId: number;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs?: number | null;
}

export interface NewNote {
  title: string;
  body: string;
}
