import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * The `tsconfig.json` of the directory, or of the first parent directory that has one.
 */
export function findConfigFile(searchPath: string): string | undefined {
    for (let directory = searchPath; ; directory = dirname(directory)) {
        const fileName = join(directory, "tsconfig.json");

        if (existsSync(fileName)) {
            return fileName;
        }

        if (dirname(directory) === directory) {
            return undefined;
        }
    }
}
