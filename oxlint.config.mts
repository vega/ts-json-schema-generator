import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
        ...cloudflare.ignorePatterns,
        "dist",
        // Everything under test/ that is not a test or its helper is a fixture, which holds unusual code on purpose.
        "test/**/*.ts",
        "test/**/*.mts",
        "!test/**/*.test.ts",
        "!test/utils.ts",
    ],
    rules: {
        "typescript/array-type": ["error", { default: "array" }],

        // Types are classes, and `instanceof` is how parsers and formatters tell them apart, also in user code.
        "@nkzw/no-instanceof": "off",
        // The compiler API types mark nodes and symbols as optional that are always there for the code that reaches
        // them, and `!` says so without a branch that never runs.
        "typescript/no-non-null-assertion": "off",
        // In the CommonJS build, `import * as ts` goes through `__importStar` of tslib, which wraps the module in an
        // object with a getter for each export. A named import reads the export from the module itself.
        "import/no-namespace": "error",
        // A type can be imported inline, next to the values of the same module.
        "import/consistent-type-specifier-style": "off",

        // Rules of the ESLint setup that the preset does not have.
        "no-return-assign": "error",
        "no-shadow": "error",
        "no-useless-call": "error",
        "no-useless-concat": "error",
        "typescript/no-base-to-string": "error",
        "typescript/no-namespace": "error",
        "typescript/no-redundant-type-constituents": "error",
        "typescript/no-this-alias": "error",
        "typescript/no-unsafe-enum-comparison": "error",
        "typescript/prefer-for-of": "error",
        "typescript/require-await": "error",
        "typescript/restrict-plus-operands": "error",
        "typescript/restrict-template-expressions": "error",
    },
    overrides: [
        {
            files: ["test/**"],
            rules: {
                // The runner of `node:test` tracks the promises that these calls return.
                "typescript/no-floating-promises": [
                    "error",
                    {
                        allowForKnownSafeCalls: [
                            { from: "package", name: ["describe", "it", "test"], package: "node:test" },
                        ],
                    },
                ],
            },
        },
        {
            // stdout and stderr are the output of the command line and of the benchmark, and the test helper prints why
            // a sample failed.
            files: ["src/Cli/**", "bench/**", "test/utils.ts"],
            rules: {
                "no-console": "off",
            },
        },
        {
            // The DOM ignores what an event listener returns, so the listeners of the playground can be async.
            files: ["playground/**"],
            rules: {
                "typescript/no-misused-promises": ["error", { checksVoidReturn: { arguments: false } }],
            },
        },
        {
            // The library also runs in a browser, so it only reaches Node.js through `src/Utils/node.ts`. The CLI is
            // not part of the library, and the macro is replaced in a bundler or in Node.js. `src/Macro/macro.ts` can
            // end up in a bundle for a browser.
            files: ["index.ts", "src/**/*.ts", "factory/**/*.ts"],
            excludeFiles: ["src/Cli/**", "src/Macro/{transform,plugin,loader,register}.ts"],
            rules: {
                "no-restricted-globals": [
                    "error",
                    {
                        name: "process",
                        message: "A browser has no `process`. Use `nodeProcess` of `src/Utils/node.ts`.",
                    },
                ],
                "no-restricted-imports": [
                    "error",
                    {
                        patterns: [
                            {
                                regex: "^node:",
                                allowTypeImports: true,
                                message: "A browser cannot import it. Add it to `src/Utils/node.ts`.",
                            },
                        ],
                    },
                ],
            },
        },
    ],
});
