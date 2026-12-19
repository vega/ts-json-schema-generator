# Pull requests

- Branch from `next` and target `next`. Only release PRs go from `next` to `stable`, using a merge commit.
- Name branches `<type>/<short-kebab-case-description>`, e.g. `fix/recursive-aliases`. Use `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci` or `perf`.
- For PRs into `next`, the Conventional Commit title becomes the squash commit subject. Use `!` if existing input produces a different schema or the change breaks public API compatibility.
- Use `.github/pull_request_template.md` for the PR description.
- Every PR opened by an AI agent MUST disclose the agent and exact model in the description, even for minor changes (e.g. `Claude Code / Claude Opus 4.1` or `Codex / GPT-6`). Never omit, guess or misrepresent this information.

## Schema fixtures

Run a single fixture with `npx tsx --test test/valid-data/<name>/index.test.ts`.
Regenerate `schema.json` with `npm run test:update` instead of editing it by hand. Check the diff for unrelated changes to other fixtures and the README's CLI usage.
