import { version } from "typescript";
import { BuildError } from "../Error/Errors.js";
import { nodeProcess } from "./node.js";

function getMajorMinor(value: string): string {
    return value.split(".", 2).join(".");
}

/**
 * Finds the compiler binary of a package that is published like `typescript` 7, for example `tsrs`. Such a package
 * locates the binary of the platform with `lib/getExePath.js`. That file is not one of its exports, so it is loaded
 * by its path.
 *
 * The package is resolved from the working directory, as it is a dependency of the project and not of the generator.
 */
export function resolveCompilerPath(packageName: string): string {
    if (!nodeProcess) {
        throw new BuildError({ messageText: "The `compiler` option starts a compiler process, which needs Node.js." });
    }

    const fs = nodeProcess.getBuiltinModule("node:fs");
    const module = nodeProcess.getBuiltinModule("node:module");
    const path = nodeProcess.getBuiltinModule("node:path");
    const url = nodeProcess.getBuiltinModule("node:url");
    const require = module.createRequire(path.join(nodeProcess.cwd(), "noop.js"));

    let directory: string;

    try {
        directory = path.dirname(require.resolve(`${packageName}/package.json`));
    } catch {
        throw new BuildError({
            messageText: `Cannot find the compiler package "${packageName}". Install it in your project.`,
        });
    }

    let compilerVersion: unknown;
    let getExePath: unknown;

    try {
        getExePath = (require(path.join(directory, "lib", "getExePath.js")) as { default?: unknown }).default;
        // A port of the compiler has its own version, and names the version of TypeScript that it follows.
        const { typescriptVersion, version: packageVersion } = require(packageName) as Record<string, unknown>;
        compilerVersion = typescriptVersion ?? packageVersion;
    } catch {
        // Reported below, as a package without these files.
    }

    if (typeof compilerVersion !== "string" || typeof getExePath !== "function") {
        throw new BuildError({
            messageText: `The package "${packageName}" is not a TypeScript 7 compiler.`,
        });
    }

    // The API client of the generator and the compiler process have to speak the same protocol.
    if (getMajorMinor(compilerVersion) !== getMajorMinor(version)) {
        throw new BuildError({
            messageText:
                `The compiler package "${packageName}" is for TypeScript ${getMajorMinor(compilerVersion)}, ` +
                `but ts-json-schema-generator uses TypeScript ${getMajorMinor(version)}.`,
        });
    }

    try {
        return (getExePath as (modules: object) => string)({ fs, module, path, url });
    } catch (error) {
        throw new BuildError({
            messageText: `Cannot find the compiler binary of "${packageName}": ${error instanceof Error ? error.message : String(error)}`,
        });
    }
}
