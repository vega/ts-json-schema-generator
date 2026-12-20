import type typescript from "typescript";
import { version as typescriptVersion } from "typescript";
import { BuildError } from "../Error/Errors.js";
import { nodeProcess } from "./node.js";

function getMajorMinor(version: string): string {
    return version.split(".", 2).join(".");
}

interface Compiler {
    /** A port of the compiler takes its major and minor version from the TypeScript release that it follows. */
    majorMinor: string;
    /** Takes the built-in modules of Node.js, so that the file itself imports none of them. */
    getExePath: (modules: object) => string;
}

/**
 * A compiler package is published like `typescript` 7, so it is read with the types of `typescript`. It locates the
 * binary of the platform with `lib/getExePath.js`. That file is not one of its exports, so it is loaded by its path.
 */
function importCompiler(require: NodeJS.Require, packageName: string, exePathFile: string): Compiler {
    try {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The file has no types that can be imported.
        const { default: getExePath } = require(exePathFile) as { default: Compiler["getExePath"] };
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- A compiler package has the exports of `typescript`.
        const { version } = require(packageName) as typeof typescript;

        return { majorMinor: getMajorMinor(version), getExePath };
    } catch {
        throw new BuildError({ messageText: `The package "${packageName}" is not a TypeScript 7 compiler.` });
    }
}

/**
 * Finds the compiler binary of a package that is published like `typescript` 7, for example `tsrs`.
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

    const compiler = importCompiler(require, packageName, path.join(directory, "lib", "getExePath.js"));
    const majorMinor = getMajorMinor(typescriptVersion);

    // The API client of the generator and the compiler process have to speak the same protocol.
    if (compiler.majorMinor !== majorMinor) {
        throw new BuildError({
            messageText:
                `The compiler package "${packageName}" is for TypeScript ${compiler.majorMinor}, ` +
                `but ts-json-schema-generator uses TypeScript ${majorMinor}.`,
        });
    }

    try {
        return compiler.getExePath({ fs, module, path, url });
    } catch (error) {
        throw new BuildError({
            messageText: `Cannot find the compiler binary of "${packageName}": ${error instanceof Error ? error.message : String(error)}`,
        });
    }
}
