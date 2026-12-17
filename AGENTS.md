# AGENTS.md

- Base work and pull requests on `next`. `stable` only receives release merges.
- Tests are fixtures in `test/valid-data/`, `test/invalid-data/` and `test/config/`: a `main.ts` with the input types, an `index.test.ts` and, for valid data, the expected `schema.json`. Run one with `npx tsx --test test/valid-data/<name>/index.test.ts`.
- Never edit `schema.json` by hand. `npm run test:update` regenerates all of them and the CLI usage in the README. Schema changes outside your fixture are regressions unless intended.
- Search open pull requests for the issue before starting. Many issues already have one.
- Name branches `<type>/<short-kebab-case-description>` with types `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci` or `perf`, for example `feat/add-login`.
- Pull request titles are Conventional Commits and become the squash commit that decides the release version. Use `!` when the generated schema changes for existing input, not only for API changes.
- Fill in `.github/pull_request_template.md` for the body.
- Every pull request opened by an AI agent MUST disclose the agent and model used (for example `Claude Code / Claude Opus 4.1` or `Codex / GPT-6`) in the description. This is mandatory, even for minor changes. Never omit, guess or misrepresent this information.
