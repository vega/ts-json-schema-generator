import type { Config } from "../src/Config.js";
import { DEFAULT_CONFIG } from "../src/Config.js";
import { SchemaGenerator } from "../src/SchemaGenerator.js";
import { createFormatter } from "./formatter.js";
import { createParser } from "./parser.js";
import { createProgram, getDefaultApi } from "./program.js";

/**
 * Dispose the generator when it is no longer needed, for example with `using generator = createGenerator(config)`.
 * This releases the program in the compiler process, unless the program was passed in as `tsProgram`.
 */
export function createGenerator(config: Config): SchemaGenerator {
    const ownsProgram = !config.tsProgram;
    const api = config.api ?? (ownsProgram ? getDefaultApi(config.compiler) : undefined);
    const completedConfig = { ...DEFAULT_CONFIG, ...config, api };
    const program = config.tsProgram || createProgram(completedConfig, api);

    try {
        const parser = createParser(program, completedConfig);
        const formatter = createFormatter(completedConfig);

        return new SchemaGenerator(program, parser, formatter, completedConfig, ownsProgram);
    } catch (error) {
        if (ownsProgram) {
            try {
                program.dispose();
            } catch {
                // Keeps the original error if the compiler process is already gone.
            }
        }

        throw error;
    }
}
