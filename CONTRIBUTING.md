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
- `test/macro` resolves the package by its name, so it needs `npm run build` first.

## Benchmark

The benchmarks reuse the inputs of the tests: `vega-lite` creates the vega-lite schema, and `fixtures/<folder>` creates the schema of all types in `test/valid-data/<folder>`. `bench/runner.mjs` runs them in two ways.

[CodSpeed](https://codspeed.io) runs them on every pull request and on pushes to `next`, compares the result with the base branch and comments on the pull request. Each benchmark links to its flame graph. CodSpeed simulates the CPU cost of the JavaScript in `createGenerator` and `createSchema`, so it does not see the compiler process of TypeScript 7 or the time spent waiting for it. The flame graphs show positions in the compiled JavaScript in `dist`.

`npm run bench` compares the checkout with a version published on npm, which it installs into `bench/.cache`. The default is the dist-tag `next`, and `npm run bench -- 2` compares with version 2. It prints a Markdown table with the time and the compiler requests of every benchmark, and lists the benchmarks that fail, give a different schema or make a different number of requests. `--runs <count>` sets how often each one is timed, and `--filter <text>` selects benchmarks by name. `npm run -s bench > report.md` saves the report. Request counts are exact. Times follow the load of the machine: in one run with identical code, single fixtures differed by up to 70% and the total by 3%.

## Command line

The code of the command line is in `src/Cli`. Its options are defined in `src/Cli/options.ts`, and the help is generated from them.

The options in the README, between `<!-- usage -->` and `<!-- usagestop -->`, are the output of `--help`. A test fails when they differ, and `npm run test:update` rewrites them.

## Publish

Publishing is handled by a 2-branch [pre-release process](https://intuit.github.io/auto/docs/generated/shipit#next-branch-default), configured in `publish-auto.yml`. All changes should be based off the default `next` branch, and are published automatically.

- PRs made into the default branch are auto-deployed to the `next` pre-release tag on NPM. The result can be installed with `npm install ts-json-schema-generator@next`
    - When merging into `next`, please use the `squash and merge` strategy.
- To release a new stable version, open a PR from `next` into `stable` using this [compare link](https://github.com/vega/ts-json-schema-generator/compare/stable...next).
    - When merging from `next` into `stable`, please use the `create a merge commit` strategy.
