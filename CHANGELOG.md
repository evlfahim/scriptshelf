# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-01

### Added
- Core library (`shelf-core`): framework-agnostic TypeScript with zero UI dependencies.
- SQLite storage layer with migrations (`better-sqlite3`).
- Core API: add/list/search/pin/link-note/link-output/export/import.
- CLI (`scriptshelf`): add, run, list, search, pin (toggle), rerun, show, note add/list/link/unlink/show, export, import.
- Output capture: run a command and store stdout/stderr/exit code/duration with the entry.
- Note linking: attach markdown notes to entries and view them together.
- Local web UI (Express + static frontend): shelf list, debounced fuzzy search, detail view with output + linked notes, add-note form, pin/rerun/delete actions, new-entry modal, export/import buttons.
- JSON export/import backup; import dedupes by content hash and reports duplicates.
- One-key rerun for pinned entries (core `rerunEntry`, CLI `scriptshelf rerun`, web `POST /api/entries/:id/rerun` + UI button).
- Fuzzy search across commands, reasons, outputs, and notes.
- Pinned shelf with pin toggle (`--pin`/`--unpin` to force).
- Unit and integration tests (Vitest) covering core, CLI, and web endpoints.
