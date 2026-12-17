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
});
