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
        "!test/**/*.test.ts",
        "!test/utils.ts",
    ],
    rules: {
        "typescript/array-type": ["error", { default: "array" }],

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
    ],
});
