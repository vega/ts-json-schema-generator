import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import stableStringify from "safe-stable-stringify";
import { createGenerator } from "../../factory/generator.js";
import type { Config } from "../Config.js";
import { BaseError } from "../Error/BaseError.js";

/**
 * Writes the schema to the file, or to stdout. Errors of the generator are printed to stderr, so that stdout only
 * ever has the schema.
 */
export function generate(config: Config, out: string | undefined): void {
    try {
        using generator = createGenerator(config);
        const schema = generator.createSchema(config.type);

        const stringify = config.sortProps ? stableStringify : JSON.stringify;
        // need as string since TS can't figure out that the string | undefined case doesn't happen
        const schemaString = (config.minify ? stringify(schema) : stringify(schema, null, 2)) as string;

        if (out) {
            mkdirSync(dirname(out), { recursive: true });
            writeFileSync(out, schemaString);
        } else {
            console.log(`${schemaString}\n`);
        }
    } catch (error) {
        if (!(error instanceof BaseError)) {
            throw error;
        }

        console.error(error.format(process.env.TTY || process.stderr.isTTY));

        if (error.cause) {
            console.error(error.cause);
        }

        process.exitCode = 1;
    }
}
