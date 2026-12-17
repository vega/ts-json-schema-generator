# AGENTS.md

## Repository

- Work is based on the `next` branch. `stable` only receives release merges.
- Source code is in `src/`, the CLI in `src/Cli/` (options in `src/Cli/options.ts`) and program setup in `factory/`.
- Tests are fixtures. Each folder in `test/valid-data/`, `test/invalid-data/` and `test/config/` has a `main.ts` with the input types and an `index.test.ts`. Valid-data folders also have the expected `schema.json`.

## Commands

- `npm ci` installs dependencies.
- `npm test` runs all tests. `npm run test:fast` skips the type checks.
- `npx tsx --test test/valid-data/<name>/index.test.ts` runs one fixture.
- `npm run test:update` regenerates every `schema.json` and the CLI usage in the README. Review the diff: schema changes outside your fixture are regressions unless intended.
- `npm run lint` checks the code and `npm run format` fixes what it can.

## Pull requests

- Check for an open pull request on the same issue before starting (`gh pr list --search "<issue number>"`). Do not open a second one for the same fix.
- Name branches `<type>/<short-kebab-case-description>`, using the same types as the title: `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `ci` or `chore`. For example `feat/expose-type-list` or `fix/keyof-union-common-keys`.
- One fix or feature per pull request. Do not bundle unrelated changes.
- Every behavior change needs a fixture. A bug fix needs a fixture that fails without the fix.
- Never edit `schema.json` by hand. Regenerate it with `npm run test:update`.
- Run `npm test` and `npm run lint` before opening the pull request. If you could not run them, say so in the body.
- The title is a Conventional Commit: `fix:`, `feat:`, `docs:`, `test:`, `refactor:`, `perf:`, `ci:` or `chore:`. Add `!` (`fix!:`) when the generated schema or the public API changes for existing input. The title becomes the squash commit and decides the release version.
- The body follows `.github/pull_request_template.md`. Keep every section and checkbox, fill them in honestly, and write "None" where a section does not apply.
- Every pull request opened by an AI agent MUST disclose the agent and the model used in the "AI assistance" section, for example `Claude Code / Claude Opus 4.1` or `Codex / GPT-6`. This is mandatory, even for minor changes. Never omit, guess or misrepresent this information.
- Use `Closes #N` only when the pull request fully fixes the issue. Otherwise write `Related to #N`.
- Open it against `next`:

```sh
gh pr create --base next --title "fix: <what changes>" --body-file <filled template>
```
