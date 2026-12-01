# ScriptShelf

**A local-first command shelf that remembers why every command was run — its output, and the notes that explain it — turning ephemeral terminal history into a searchable, annotated knowledge base.**

![ScriptShelf desktop](docs/screenshots/desktop.png)

No accounts, no network; everything lives in a local SQLite database.

## Why ScriptShelf?

Terminal history tells you *what* you ran, but not *why*, and it doesn't keep the output or the context. ScriptShelf attaches a required "why" note, the command's output, and linked markdown notes to every entry — and makes all of it searchable.

| Tool | History | Why / context | Output stored | Note linking |
| --- | --- | --- | --- | --- |
| d3arkw/simple-terminal | ✅ | ❌ | ❌ | separate |
| shubham-k-jha-dev/smart-linux-assistant | ✅ | ❌ | ❌ | ❌ |
| ohbryt/memux | ✅ | ❌ | ❌ | side feature |
| cibofdevs/snippets, H4ad/openrunner | ✅ | ❌ | ❌ | ❌ |
| **ScriptShelf** | ✅ | ✅ required | ✅ | ✅ linked |

## Features

- Capture commands with a required **why** note plus optional project/tags
- Store command output (stdout/stderr/exit code/duration) with each entry
- Link markdown notes to entries and view them together
- Fuzzy search across commands, reasons, outputs, and notes
- Pinned shelf with one-key rerun
- Local-first SQLite storage — no accounts or network
- CLI + local web UI (same core)
- JSON export/import for backup (dedupes by content hash)
- Framework-agnostic core library (`shelf-core`) so a VS Code plugin can wrap it

![ScriptShelf mobile](docs/screenshots/mobile.png)

## Install & run

Requires Node.js >= 20.

```bash
npm install
npm run build      # tsc + copies web UI into dist/web/public
npm test           # vitest (unit + integration)
```

### CLI

```bash
npm run build
node dist/cli/index.js --help        # or: npx scriptshelf --help
```

Database location: `$SCRIPTSHELF_DB` if set, otherwise `~/.scriptshelf/shelf.db`.

| Command | Description |
| --- | --- |
| `scriptshelf add "<cmd>" -w "<why>" [-p project] [-t tag1,tag2] [--pin]` | Record a command |
| `scriptshelf run "<cmd>" -w "<why>" [-p project] [-t tags] [--pin]` | Run a command, record it and its output |
| `scriptshelf list [--pinned] [-n limit]` | List entries (pinned first) |
| `scriptshelf search "<query>" [-n limit]` | Fuzzy search across commands/reasons/outputs/notes |
| `scriptshelf pin <id> [--pin\|--unpin]` | Toggle pin state (`--pin`/`--unpin` force it) |
| `scriptshelf rerun <id>` | Re-run an entry's command and record the new output |
| `scriptshelf show <id>` | Show one entry with outputs and linked notes |
| `scriptshelf note add <entryId> -t "<title>" [-b "<body>"]` | Add a markdown note (title required) to an entry |
| `scriptshelf note list <entryId>` | List notes linked to an entry |
| `scriptshelf note link <entryId> <noteId>` | Link an existing note to an entry |
| `scriptshelf note unlink <entryId> <noteId>` | Unlink a note |
| `scriptshelf note show <noteId>` | Show a note |
| `scriptshelf export [-o file]` | Export the shelf as JSON (default: stdout) |
| `scriptshelf import <file>` | Import a shelf from a JSON file (dedupes by content hash; warns on duplicates) |

Examples:

```bash
scriptshelf run "npm test" -w "verify before release" -p web --pin
scriptshelf search "release"
scriptshelf show 3
scriptshelf note add 3 -t "why this matters" -b "details"
scriptshelf export -o backup.json
```

### Web UI

```bash
npm run build
npm run web        # node dist/web/server.js
```

Then open http://localhost:3000 (override with `PORT`, DB with `SCRIPTSHELF_DB`).

The server exposes the core API as JSON endpoints:

- `GET /api/health`
- `GET/POST /api/entries`, `GET/PATCH/DELETE /api/entries/:id`, `POST /api/entries/:id/rerun`
- `GET /api/search?q=...`
- `GET/POST /api/entries/:id/outputs`
- `GET/POST /api/notes`, `GET/PATCH/DELETE /api/notes/:id`
- `GET/POST /api/entries/:id/notes`, `POST /api/entries/:id/notes/link`, `DELETE /api/entries/:id/notes/:noteId`
- `GET /api/export`, `POST /api/import` (returns `{ entries, notes, outputs, skipped, duplicates }`)

The UI provides a shelf list with pinned toggle, debounced fuzzy search, a detail view (command, why, tags, outputs, linked notes), add-note form, pin/rerun/delete actions, a new-entry modal, and export/import buttons.

## Tests

```bash
npm test           # vitest — unit + integration (spawns built CLI/server against temp DBs)
npm run typecheck  # tsc --noEmit
```

## Core library (`shelf-core`)

The core is framework-agnostic TypeScript with zero UI dependencies. Import it from the package root:

```ts
import { ShelfStore, runAndRecord } from "scriptshelf";

const store = new ShelfStore("/path/to/shelf.db");
const entry = store.addEntry({ command: "npm test", why: "verify", tags: ["ci"] });
const results = store.search("verify");
store.close();
```

Exports: `ShelfStore` (add/list/search/pin/link-note/link-output/export/import), `runCommand`/`runAndRecord`/`rerunEntry` (capture output, re-run an entry), types (`CommandEntry`, `Note`, `Tag`, `Output`, `SearchResult`, `ShelfExport`), and `getShelfInfo()`.

### Becoming a VS Code plugin

The VS Code extension should import the built core (`dist/core/index.js`) in its TypeScript extension host — no rewrite needed:

1. Add `scriptshelf` (or a local path dependency on this repo) to the extension's `package.json`.
2. In the extension entry, open a `ShelfStore` at a path inside the workspace storage (e.g. `context.globalStorageUri`), reusing the same SQLite file as the CLI/web UI.
3. Add a sidebar webview that calls the same store (or a small JSON bridge) to render the shelf list, search box, and detail view — mirroring the web UI.
4. Register a `Run from shelf` command that calls `runAndRecord(entry.command, { why: entry.why, ... })` and stores the output via `store.addOutput(...)`.
5. Keep the extension thin: all storage, search, and output capture live in the core, so CLI, web UI, and the plugin stay consistent.

## Development

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # build dist/
```

Layout: `src/core` (framework-agnostic library), `src/cli` (commander CLI), `src/web` (Express server + static UI). Tests live next to sources (`*.test.ts`); integration tests spawn the built CLI/server against temp databases.

## License

MIT
