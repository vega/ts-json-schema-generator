import { styleText } from "node:util";
import pkg from "../../package.json";
import { help } from "./help.js";
import { parse, UsageError } from "./parse.js";
import { notifyUpdate } from "./update.js";

export async function main(argv: string[]): Promise<void> {
    try {
        const command = parse(argv);

        if (command.action === "help") {
            console.log(help());
        } else if (command.action === "version") {
            console.log(pkg.version);
        } else {
            // Imported here, so that --help and --version do not load the compiler API.
            const { generate } = await import("./generate.js");

            generate(command.config, command.out);
        }
    } catch (error) {
        if (!(error instanceof UsageError)) {
            throw error;
        }

        const prefix = styleText("red", "error:", { stream: process.stderr });

        console.error(`${prefix} ${error.message}\nRun with --help to see the options.`);
        process.exitCode = 1;
    }

    notifyUpdate(pkg.version);
}
