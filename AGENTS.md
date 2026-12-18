# Pull requests

- Branch from `next` and target `next`. Only release PRs go from `next` to `stable`, using a merge commit.
- Name branches `<type>/<short-kebab-case-description>`, e.g. `fix/recursive-aliases`. Use `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci` or `perf`.
- For PRs into `next`, the Conventional Commit title becomes the squash commit subject. Use `!` if existing input produces a different schema or the change breaks public API compatibility.
- Use `.github/pull_request_template.md` for the PR description.
- Every PR opened by an AI agent MUST disclose the agent and exact model in the description, even for minor changes (e.g. `Claude Code / Claude Opus 4.1` or `Codex / GPT-6`). Never omit, guess or misrepresent this information.

## Schema fixtures

Run a single fixture with `npx tsx --test test/valid-data/<name>/index.test.ts`.
Regenerate `schema.json` with `npm run test:update` instead of editing it by hand. Check the diff for unrelated changes to other fixtures and the README's CLI usage.

## Performance

The TypeScript 7 compiler runs in a separate process. A call on the checker, a symbol or a type is a synchronous request to it, unless the syntax tree or a cache has the answer.

- Read from the syntax tree where it has the answer, and use the helpers in `src/Utils/checkerCache.ts` instead of calling the checker directly.
- `test/vega-lite/vega-lite.test.ts` fails above `MAX_REQUESTS` compiler requests. Raise the limit only for a change that needs the requests, and say why in the PR.

## Slowdowns

`npm run bench` compares the checkout with the npm tag `next`, and `npm run bench -- latest` with version 2. `CONTRIBUTING.md` explains the options and the report.

1. Run `npm run bench` before changing anything and read the request counts first. They are exact. A change in the time of `vega-lite` below about 3% is noise, and so is a change in the time of a single fixture unless it is large.
2. If the requests went up, the fixtures with more requests show which types are affected. Look for new checker, symbol and type calls in `git diff origin/next -- src factory`.
3. If the requests are equal, run `npm run bench -- --profile --workload vega-lite` and compare `base.profile.txt` with `head.profile.txt` in the newest folder of `bench/results`.
4. Put the numbers of before and after in the PR.
