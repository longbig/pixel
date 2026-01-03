# Repository Guidelines

## Project Structure & Module Organization
- Use a clear layout: `src/` (runtime code), `tests/` (unit/integration), `scripts/` (dev/CI helpers), `assets/` (images/fonts), `docs/` (design/specs). Add `.env.example` for config.
- Keep modules focused; prefer small files. Public APIs live in `src/<module>/index.*`. Avoid circular dependencies.

## Build, Test, and Development Commands
- Prefer project scripts or a Makefile if present.
  - Build: `make build` or `npm run build` (compiles to `dist/`).
  - Test: `make test` or `npm test` (runs unit tests, prints coverage).
  - Dev: `make dev` or `npm run dev` (local watch/server).
  - Lint/format: `make lint` or `npm run lint && npm run format`.

## Coding Style & Naming Conventions
- Indentation: 2 spaces; max line length: 100; UTF-8 files with LF endings.
- Names: directories/files `kebab-case`; variables/functions `camelCase`; types/classes `PascalCase`; constants `UPPER_SNAKE_CASE`.
- Tools (use if configured): ESLint + Prettier, EditorConfig. Run `npm run lint` and `npm run format` before PRs.

## Testing Guidelines
- Place tests in `tests/` mirroring `src/` paths; name files `*.test.*` or `*.spec.*`.
- Include fast unit tests for each public module and at least one integration test per feature.
- Target ≥80% line coverage; add regression tests when fixing bugs.

## Commit & Pull Request Guidelines
- Commits: follow Conventional Commits, e.g., `feat(ui): add pixel grid overlay` or `fix(core): guard null frame size`.
- PRs: include a concise description, linked issue(s), screenshots or CLI output for visible changes, and notes on tests/risks.
- Keep PRs small and focused; update docs and `.env.example` when config changes.

## Security & Configuration Tips
- Never commit secrets; load from env and document in `docs/` and `.env.example`.
- Add sensitive paths to `.gitignore`. Review third-party licenses before adding deps.
