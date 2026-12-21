# Tests

`npm test` runs every test and `npm run test:fast` skips the type checks. Run one file with `npx tsx --test <file>`.

| Folder         | Tests                                                            |
| -------------- | ---------------------------------------------------------------- |
| `valid-data`   | Fixtures that generate a schema                                  |
| `config`       | Fixtures that generate a schema with config options              |
| `invalid-data` | Fixtures that throw an error                                     |
| `unit`         | Single functions and the programmatic API                        |
| `cli`          | The command line, and the options in the README against `--help` |
| `vega-lite`    | The vega-lite schema and its number of compiler requests         |

## Fixtures

A fixture is a folder with these files:

- `main.ts` holds the types. Every `.ts` file in the folder except `*.test.ts` is compiled.
- `index.test.ts` calls `assertValidSchema`, `assertConfigSchema` or `assertInvalidSchema` from `test/utils.ts` with the folder name and the type to generate. The type `"*"` creates every exported type. `assertValidSchema` can also check samples against the schema with `validSamples` and `invalidSamples`.
- `schema.json` is the expected schema. Invalid fixtures have the expected error message in `index.test.ts` instead.

Extend the closest fixture when the case fits there, and add a folder only when no fixture has the same subject.

To add or change a fixture:

1. Edit `main.ts` and `index.test.ts`.
2. Run `npm run test:update`, which writes `schema.json` for every fixture and the options in the README. Check `git diff` for changes in other fixtures.
3. Run the fixture with `npx tsx --test test/valid-data/<name>/index.test.ts`.

Do not edit `schema.json` by hand. A test fails when it is not formatted the way `npm run test:update` writes it.

The fixtures compile with `test/tsconfig.fixtures.json`, which does not load `@types/node` or the DOM library. A fixture that needs them passes `tsconfig: undefined` in `index.test.ts` and says why in a comment.
