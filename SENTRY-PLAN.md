# ScriptShelf

> ScriptShelf is a local-first command shelf that records every command with the reason it was run, its output, and links it to notes — turning ephemeral terminal history into a searchable, annotated knowledge base.

Task: ScriptShelf: local-first command shelf that remembers why each script/command was run and links output to notes; better than terminal history by attaching context, later a VS Code plugin #devtools #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- d3arkw/simple-terminal: notes and history are separate, no context or output linking
- shubham-k-jha-dev/smart-linux-assistant: history exists but no persistent 'why' or note linkage
- ohbryt/memux: great TUI but notes are a side feature, not tied to commands
- cibofdevs/snippets and H4ad/openrunner: command runners without context or output-to-note linking

## Features
- Capture commands with a required 'why' note and optional project/tags
- Store command output with each entry and link it to markdown notes
- Fuzzy search across commands, reasons, outputs, and notes
- Shelf of pinned/favorite commands with one-key rerun
- Local-first SQLite storage, no accounts or network
- CLI plus local web UI (same core)
- Export/import shelf as JSON for backup
- Core logic as a framework-agnostic library so a VS Code plugin can wrap it

## Stack
TypeScript/Node (core library) + better-sqlite3 + CLI (commander) + local web UI (Express + vanilla/HTMX frontend) + Vitest; core has zero UI dependencies

## Becoming a plugin
VS Code extension: the core library (shelf-core) is imported by the extension's TypeScript host; the plugin adds a sidebar webview and a 'Run from shelf' command, reusing the same SQLite store and search API — no rewrite

## Steps
- [x] 1. Init npm project with TypeScript, Vitest, and a src/core vs src/cli vs src/web folder layout
- [x] 2. Define core types (CommandEntry, Note, Tag) and a SQLite storage layer with migrations
- [x] 3. Implement core API: add/list/search/pin/link-note/link-output with unit tests
- [x] 4. Build CLI (add, run, list, search, pin, show) wrapping the core API
- [x] 5. Add output capture: run a command, store stdout/stderr/exit code with the entry
- [x] 6. Add note linking: attach markdown notes to entries and view them together
- [x] 7. Build local web server exposing the core API as JSON endpoints
- [x] 8. Build web UI: shelf list, search box, detail view with output + linked notes
- [x] 9. Add export/import JSON backup commands and a web button
- [x] 10. Write integration tests for CLI and web endpoints
- [x] 11. Write README: how to run CLI/web locally and how to wrap core as a VS Code plugin
- [x] 12. Add a rerun command/button (CLI + web + core API) for pinned entries and wire it into the shelf UI.
- [x] 13. Fix README note-add docs to match the CLI (require -t/--title) or make title optional.
- [ ] 14. Make import dedupe/upsert by id or content hash and warn on duplicates.
- [ ] 15. Make pin toggle by default (or document the explicit --unpin behavior clearly).
