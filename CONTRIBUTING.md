# Contributing

All changes are based off the default `next` branch. Install the dependencies with `npm ci`.

## Run locally

`npm run --silent run -- --path 'test/valid-data/type-mapped-array/*.ts' --type 'MyObject'`

The script builds the project and runs the compiled command line.

## Debug

`npm run --silent debug -- --path 'test/valid-data/type-mapped-array/*.ts' --type 'MyObject'`

And connect via the debugger protocol.

[AST Explorer](https://astexplorer.net/) is amazing for developers of this tool!

## Test

- `npm test` runs all tests, `npm run test:fast` skips the type checks.
- `npm run lint` checks the code and `npm run format` fixes what it can. Both use [Oxlint](https://oxc.rs/docs/guide/usage/linter) with the rules of [@cloudflare/oxlint-config](https://github.com/cloudflare/oxlint-config), and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter).
- `npm run test:update` rewrites the expected schemas of the tests. See [test/README.md](test/README.md) for adding a test case.

## Benchmark

`npm run bench` builds the checkout and compares it with the version published under the npm dist-tag `next`. Give another version or dist-tag as the first argument, for example `npm run bench -- latest` or `npm run bench -- 3.0.0-next.4 --profile`.

- `--rounds`, `--iterations` and `--fixture-passes` set how often each workload runs, `--workload vega-lite` or `--workload fixtures` runs only one of them, and `--no-build` skips the build.
- `--profile` also writes a CPU profile and a text summary of it for each version.
- The published version is installed into `bench/.cache`, so the harness needs network access to npm. Each run writes `result.json` and `report.md` to a new folder in `bench/results` and prints the report. The report consists of tables and Mermaid charts, which GitHub renders.

The `vega-lite` workload creates the vega-lite schema in several processes per version. A time change is marked as a difference only when the ranges of the two versions do not overlap. If they overlap, it is within noise. One round gives no noise estimate. The `fixtures` workload creates the schemas of all folders in `test/valid-data` in one process per version. The report lists the outcome of every fixture: same or different output, or failed on one or both versions. The fixture folders belong to the checkout, so an older version may fail on them. The fixture times follow the load of the machine, so they only show large differences. With TypeScript 7 the report also counts the requests to the compiler process, which do not depend on the load of the machine. The fixtures are skipped against a version that runs TypeScript 6, unless `--workload fixtures` is given.

With the default options, a change in total time below about 3% is not detected, and a change of 3% to 8% only on a quiet machine. Request counts are the sensitive signal.

Differences in the output are listed for information. The tests decide whether a schema is correct.

### CodSpeed

The CodSpeed workflow runs `bench/runner.mjs` under [CodSpeed](https://codspeed.io) on pull requests and on pushes to `next`. It measures one benchmark for `vega-lite` and one for each folder in `test/valid-data`, named `fixtures/<folder>`, split over five jobs. Each benchmark runs the generator once on a fresh program, after one unmeasured run, and CodSpeed simulates the CPU cost of that run.

- The program is created outside the measurement. The measurement covers `createGenerator` and `createSchema`, which includes the JavaScript side of the `typescript` client.
- The compiler process of TypeScript 7 is neither traced nor measured, and the time spent waiting for it is a system call, which CodSpeed does not count. More compiler requests show up only as more work in the client.
- CodSpeed compares a pull request with the latest commit of the base branch that has a CodSpeed run, so the comparison starts once the workflow has run on `next`.

CodSpeed and `npm run bench` measure different things:

|              | CodSpeed                                                                                                     | `npm run bench`                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| runs         | in CI, on every pull request and push to `next`                                                              | by hand                                                                                                                  |
| compares     | the pull request with the latest run of its base branch                                                      | the checkout with a published version, including version 2                                                               |
| measures     | simulated CPU time of the JavaScript in the process: the generator and the `typescript` client               | real time of program and schema creation, compiler requests, bytes and compiler time, and whether the output is the same |
| does not see | the compiler process, the time waiting for it, program creation, request counts as a number                  | time changes below about 3%                                                                                              |
| output       | a comment and the check `CodSpeed Performance Analysis` on the pull request, flame graphs on app.codspeed.io | `report.md`, `result.json` and CPU profiles in `bench/results`                                                           |

To investigate a regression, open the link in the CodSpeed comment on the pull request and compare the flame graphs of the benchmark. Agents can use the [CodSpeed MCP server](https://codspeed.io/docs/ai/mcp), for example `compare_runs` and `query_flamegraph`. `npm run bench` then shows whether the request counts changed.

The flame graphs show positions in the compiled JavaScript in `dist`, not in the TypeScript sources. Function names are the same in both. For an anonymous function, look up the line in `dist` after `npm run build`.

## Command line

The code of the command line is in `src/Cli`. Its options are defined in `src/Cli/options.ts`, and the help is generated from them.

The options in the README, between `<!-- usage -->` and `<!-- usagestop -->`, are the output of `--help`. A test fails when they differ, and `npm run test:update` rewrites them.

## Publish

Publishing is handled by a 2-branch [pre-release process](https://intuit.github.io/auto/docs/generated/shipit#next-branch-default), configured in `publish-auto.yml`. All changes should be based off the default `next` branch, and are published automatically.

- PRs made into the default branch are auto-deployed to the `next` pre-release tag on NPM. The result can be installed with `npm install ts-json-schema-generator@next`
    - When merging into `next`, please use the `squash and merge` strategy.
- To release a new stable version, open a PR from `next` into `stable` using this [compare link](https://github.com/vega/ts-json-schema-generator/compare/stable...next).
    - When merging from `next` into `stable`, please use the `create a merge commit` strategy.
