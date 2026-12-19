# Pull requests

- Branch from `next` and target `next`. Only releases target `stable`.
- Name branches `<type>/<short-kebab-case-description>`, e.g. `fix/recursive-aliases`.
- Use Conventional Commit titles. Add `!` when existing input produces a different schema or the change breaks public API compatibility.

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

## Performance

The TypeScript 7 compiler runs in a separate process. A call on the checker, a symbol or a type is a synchronous request to it, unless the syntax tree or a cache has the answer.

- Read from the syntax tree where it has the answer, and use the helpers in `src/Utils/checkerCache.ts` instead of calling the checker directly.
- `test/vega-lite/vega-lite.test.ts` fails above `MAX_REQUESTS` compiler requests. Raise the limit only for a change that needs the requests, and say why in the PR.

## Slowdowns

CodSpeed measures every PR against `next` and comments on it. Its benchmarks are `vega-lite` and `fixtures/<folder>` for each `test/valid-data/<folder>`. It sees the JavaScript of the generator and of the `typescript` client, not the compiler process and not request counts.

`npm run bench` compares the checkout with the npm tag `next`, and `npm run bench -- latest` with version 2. `CONTRIBUTING.md` explains the options, the report and CodSpeed.

1. On a PR, read the CodSpeed comment: `gh pr view <number> --json comments --jq '.comments[] | select(.body | contains("CODSPEED_PERFORMANCE_REPORT_COMMENT")) | .body'`. The slower benchmarks show which types are affected, and each one links to its flame graph. With the CodSpeed MCP server, use `compare_runs` and `query_flamegraph` with `base_run_id`.
2. Run `npm run bench` before changing anything and read the request counts first. They are exact. A change in the time of `vega-lite` below about 3% is noise, and so is a change in the time of a single fixture unless it is large.
3. If the requests went up, the fixtures with more requests show which types are affected. Look for new checker, symbol and type calls in `git diff origin/next -- src factory`.
4. If the requests are equal, run `npm run bench -- --profile --workload vega-lite` and compare `base.profile.txt` with `head.profile.txt` in the newest folder of `bench/results`.
5. Put the numbers of before and after in a PR artifact.
