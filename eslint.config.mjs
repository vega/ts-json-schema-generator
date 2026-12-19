import { registerHooks } from "node:module";
import eslint from "@eslint/js";
import globals from "globals";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";

// typescript-eslint needs the JavaScript compiler API, which TypeScript 7 does not ship. Its `typescript` imports
// resolve to the copy that is installed as `typescript-6`.
registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === "typescript" || specifier.startsWith("typescript/")) {
            specifier = specifier.replace("typescript", "typescript-6");
        }
        return nextResolve(specifier, context);
    },
});

// Has to be loaded after the hook above is registered, so it cannot be a static import.
const { default: tseslint } = await import("typescript-eslint");

/** @type {import('@types/eslint').Linter.Config[]} */
export default tseslint.config(
    {
        ignores: ["dist", "cjs", "build", "eslint.config.mjs", "bin/ts-json-schema-generator.js"],
    },
    eslint.configs.recommended,
    {
        files: [
            "index.ts",
            "src/**/*.ts",
            "factory/**/*.ts",
            "bin/**",
            "test/**/*.test.ts",
            "test/utils.ts",
        ],
        extends: tseslint.configs.recommendedTypeChecked,
        languageOptions: {
            sourceType: "commonjs",
            parserOptions: {
                project: "tsconfig.eslint.json",
                tsconfigRootDir: import.meta.dirname,
            },
        },
        rules: {
            "@typescript-eslint/explicit-function-return-type": "off",
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/consistent-type-imports": "error",
            "@typescript-eslint/prefer-for-of": "error",
            "@typescript-eslint/no-require-imports": "error",
            "@typescript-eslint/no-parameter-properties": "off",
            "no-unused-vars": "off",
            "@typescript-eslint/no-unused-vars": [
                "error",
                {
                    vars: "all",
                    args: "none",
                    ignoreRestSiblings: true,
                },
            ],
            "@typescript-eslint/no-object-literal-type-assertion": "off",
            "@typescript-eslint/no-namespace": "error",
            "@typescript-eslint/no-non-null-assertion": "off",
            "@typescript-eslint/no-unsafe-assignment": "warn",
            "@typescript-eslint/no-unsafe-member-access": "warn",
            "@typescript-eslint/no-unsafe-return": "warn",
            "@typescript-eslint/no-unsafe-argument": "warn",
            "@typescript-eslint/no-unsafe-call": "warn",
            "@typescript-eslint/no-floating-promises": "off",
            "@typescript-eslint/no-unnecessary-type-assertion": "warn",
            "no-alert": "error",
            "prefer-const": "error",
            "no-return-assign": "error",
            "no-useless-call": "error",
            "no-shadow": "error",
            "no-useless-concat": "error",
            "no-undef": "off",
            "no-prototype-builtins": "off",
        },
    },
    {
        // The library also runs in a browser, so it only reaches Node.js through `src/Utils/node.ts`. The CLI is not
        // part of the library.
        files: ["index.ts", "src/**/*.ts", "factory/**/*.ts"],
        ignores: ["src/Cli/**"],
        rules: {
            "no-restricted-globals": [
                "error",
                { name: "process", message: "A browser has no `process`. Use `nodeProcess` of `src/Utils/node.ts`." },
            ],
            "@typescript-eslint/no-restricted-imports": [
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
    {
        files: ["*.js"],
        ...tseslint.configs.disableTypeChecked,
    },
    {
        files: ["test/**/*.test.ts"],
        languageOptions: {
            globals: {
                ...globals.commonjs,
            },
        },
    },
    { files: ["playground/main.js"], languageOptions: { globals: globals.browser } },
    { files: ["playground/worker.js"], languageOptions: { globals: globals.worker } },
    eslintPluginPrettierRecommended,
);
