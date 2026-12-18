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
- `npm run lint` checks the code and `npm run format` fixes what it can.
- `npm run test:update` rewrites the expected schemas of the tests. See [test/README.md](test/README.md) for adding a test case.

## Benchmarks

`npm run bench` builds the project and runs the benchmarks in `bench/` with Vitest. They measure the built package in `dist`, on the schemas of vega-lite, vega and a small test fixture.

The [CodSpeed workflow](.github/workflows/codspeed.yml) runs them on every pull request and on `next`, and [CodSpeed](https://app.codspeed.io/vega/ts-json-schema-generator) reports the changes in performance on the pull request. The compiler runs in its own process, so the benchmarks measure walltime on a dedicated CodSpeed machine.

## Command line

The code of the command line is in `src/Cli`. Its options are defined in `src/Cli/options.ts`, and the help is generated from them.

The options in the README, between `<!-- usage -->` and `<!-- usagestop -->`, are the output of `--help`. A test fails when they differ, and `npm run test:update` rewrites them.

## Publish

Publishing is handled by a 2-branch [pre-release process](https://intuit.github.io/auto/docs/generated/shipit#next-branch-default), configured in `publish-auto.yml`. All changes should be based off the default `next` branch, and are published automatically.

- PRs made into the default branch are auto-deployed to the `next` pre-release tag on NPM. The result can be installed with `npm install ts-json-schema-generator@next`
    - When merging into `next`, please use the `squash and merge` strategy.
- To release a new stable version, open a PR from `next` into `stable` using this [compare link](https://github.com/vega/ts-json-schema-generator/compare/stable...next).
    - When merging from `next` into `stable`, please use the `create a merge commit` strategy.
