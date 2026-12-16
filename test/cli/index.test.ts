import assert from "node:assert";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.resolve(__dirname, "../..");
const README = path.resolve(ROOT, "README.md");

function run(...args: string[]) {
    return spawnSync(process.execPath, ["--import", "tsx", "bin/dev.js", ...args], {
        cwd: ROOT,
        encoding: "utf8",
        // The test runner forces colors in a terminal, and the help would be wrapped at another width.
        env: { ...process.env, FORCE_COLOR: "0", OCLIF_COLUMNS: "80" },
    });
}

describe("Command line", () => {
    it("generates the schema of several types from several paths", () => {
        const { status, stdout } = run(
            "--type",
            "First",
            "Second",
            "--additional-properties",
            "--",
            "test/cli/first.ts",
            "test/cli/second.ts",
        );

        assert.strictEqual(status, 0);
        assert.deepStrictEqual(JSON.parse(stdout), {
            $schema: "http://json-schema.org/draft-07/schema#",
            definitions: {
                First: { properties: { a: { type: "number" } }, type: "object" },
                Second: { properties: { b: { type: "string" } }, required: ["b"], type: "object" },
            },
        });
    });

    it("reports errors on stderr and keeps stdout empty", () => {
        const { status, stdout, stderr } = run("--type", "Missing", "--", "test/cli/first.ts");

        assert.strictEqual(status, 1);
        assert.strictEqual(stdout, "");
        assert.match(stderr, /No root type "Missing" found/);
    });

    it("documents the current help output in the README", () => {
        const readme = fs.readFileSync(README, "utf8").replaceAll("\r\n", "\n");
        const help = run("--help");
        const usage = `<!-- usage -->\n\n\`\`\`\n${help.stdout.trim()}\n\`\`\`\n\n<!-- usagestop -->`;

        assert.strictEqual(help.status, 0);

        if (process.env.UPDATE_SCHEMA) {
            fs.writeFileSync(
                README,
                readme.replace(/<!-- usage -->[\s\S]*<!-- usagestop -->/, () => usage),
            );
        } else {
            assert.ok(readme.includes(usage), "The options in the README are outdated. Run `npm run test:update`.");
        }
    });
});
