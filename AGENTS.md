# Pull requests

- Branch from `next` and target `next`. Only releases target `stable`.
- Name branches `<type>/<short-kebab-case-description>`, e.g. `fix/recursive-aliases`.
- Use Conventional Commit titles. Add `!` only when behaviour that was correct stops working: input with a correct schema gets a different schema or an error, or a documented option changes or is removed. A bug fix is not breaking, even when something relied on the bug. `!` asks reviewers to look closer and does not make a major release: maintainers decide those, with the `major` label.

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

- Not every change needs its own test, and not every case needs its own fixture or test file.
- Before adding a test, read the tests and fixtures of the same feature, and extend the closest one when the case fits there.
- Add a fixture only when none has the same subject, and keep each fixture to what its name says.

## Performance

The TypeScript 7 compiler runs in a separate process. A call on the checker, a symbol or a type is a synchronous request to it, unless the syntax tree or a cache has the answer.

- Read from the syntax tree where it has the answer, and use the helpers in `src/Utils/checkerCache.ts` instead of calling the checker directly.
- `test/vega-lite/vega-lite.test.ts` fails above `MAX_REQUESTS` compiler requests. Raise the limit only for a change that needs the requests, and say why in the PR.
- Do not predict the answer of the compiler, or of another part of the generator, from a hardcoded list of `SyntaxKind`s or names. The list is right for today's fixtures and wrong for the next kind, and no test notices. Read a property instead, like `node.name`, `symbol.flags` or a guard of `typescript/ast`, or share one definition with the code that the list repeats.
- When only a list can decide, it may only select what takes the fast path. Everything else takes the slow path, and the PR says why the list is needed.

## Slowdowns

CodSpeed measures every PR against `next` and comments on it. Its benchmarks are `vega-lite` and `fixtures/<folder>` for each `test/valid-data/<folder>`. It sees the JavaScript of the generator and of the `typescript` client, not the compiler process and not request counts.

`npm run bench` runs the same benchmarks on the checkout and on the npm tag `next`, and prints the time and the compiler requests of each. `CONTRIBUTING.md` explains both.

1. On a PR, read the CodSpeed comment: `gh pr view <number> --json comments --jq '.comments[] | select(.body | contains("CODSPEED_PERFORMANCE_REPORT_COMMENT")) | .body'`. The slower benchmarks show which types are affected, and each one links to its flame graph. With the CodSpeed MCP server, use `compare_runs` and `query_flamegraph` with `base_run_id`.
2. Run `npm run bench` and read the request counts. They are exact. Times are noisy.
3. If the requests went up, the benchmarks with more requests show which types are affected. Look for new checker, symbol and type calls in `git diff origin/next -- src factory`.
4. If the requests are equal, compare the flame graphs from step 1. They show positions in the compiled JavaScript in `dist`.
5. Put the numbers of before and after in a PR artifact.
