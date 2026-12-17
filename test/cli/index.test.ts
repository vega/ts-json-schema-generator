import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { it } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { help } from "../../src/Cli/help.js";

const README = path.resolve(__dirname, "../../README.md");

it("documents the current help output in the README", () => {
    const readme = fs.readFileSync(README, "utf8").replaceAll("\r\n", "\n");
    // The test runner forces colors when it runs in a terminal.
    const usage = `<!-- usage -->\n\n\`\`\`\n${stripVTControlCharacters(help())}\n\`\`\`\n\n<!-- usagestop -->`;

    if (process.env.UPDATE_SCHEMA) {
        fs.writeFileSync(
            README,
            readme.replace(/<!-- usage -->[\s\S]*<!-- usagestop -->/, () => usage),
        );
    } else {
        assert.ok(readme.includes(usage), "The options in the README are outdated. Run `npm run test:update`.");
    }
});
