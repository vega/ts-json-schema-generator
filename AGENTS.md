# Pull requests

- Branch from `next` and target `next`. Only releases target `stable`.
- Name branches `<type>/<short-kebab-case-description>`, e.g. `fix/recursive-aliases`.
- Use Conventional Commit titles. Add `!` for breaking changes to the public API or schema validation. Renaming generated definitions and updating their `$ref` paths together generally doesn't require `!`.

## PR descriptions

- Follow `.github/pull_request_template.md`.
- Keep descriptions under 100 words. Prefer one or two sentences.
- Explain what changes and why. Link relevant issues.
- Skip headings, checklists, test results, implementation walkthroughs and file-by-file summaries.
- Mention breaking changes, migration steps and required maintainer actions when applicable.
- Put detailed analysis, benchmarks and investigation notes in PR artifacts.
- Every PR written or opened by an AI agent MUST end with a single line naming each agent and exact model used, even for minor edits (e.g. `AI: OpenCode / Claude Opus 4.1`). Never omit, guess or misrepresent this information.

## Schema fixtures

Run a single fixture with `npx tsx --test test/valid-data/<name>/index.test.ts`.
Regenerate `schema.json` with `npm run test:update`. Check for unintended changes to other fixtures and the README's CLI usage.
