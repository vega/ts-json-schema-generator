import * as fs from "node:fs";
import * as path from "node:path";
import { globSync } from "glob";
import normalize from "normalize-path";
import {
    API,
    ModuleKind,
    ScriptTarget,
    sortAndDeduplicateDiagnostics,
    type CompilerOptions,
    type ParsedCommandLine,
    type Program,
    type RawCompilerOptions,
} from "typescript/sync";
import type { CompletedConfig, Config } from "../src/Config.js";
import { BuildError } from "../src/Error/Errors.js";

let defaultApi: API | undefined;

/**
 * Returns the TypeScript API session that is shared by all programs that are created without an explicit session.
 *
 * The session is backed by a child process running the native TypeScript compiler. It is started the first time it is
 * needed and does not keep the Node.js process alive.
 */
export function getDefaultApi(): API {
    defaultApi ??= new API();
    return defaultApi;
}

/**
 * Closes the shared TypeScript API session, if there is one. Programs that were created from it can no longer be used.
 */
export function closeDefaultApi(): void {
    const api = defaultApi;
    defaultApi = undefined;

    try {
        api?.close();
    } catch {
        // The compiler process is already gone.
    }
}

function loadTsConfigFile(configFile: string, api: API): ParsedCommandLine {
    configFile = path.resolve(configFile);

    if (!fs.existsSync(configFile)) {
        throw new BuildError({
            messageText: `Cannot read config file "${configFile}"`,
        });
    }

    const { config, error } = api.readConfigFile(configFile);

    if (error) {
        throw new BuildError({ ...error, messageText: error.text });
    }

    if (!config) {
        throw new BuildError({
            messageText: `Invalid parsed config file "${configFile}"`,
        });
    }

    const parseResult = api.parseJsonConfigFileContent(config, { configFileName: configFile });
    const options: CompilerOptions = { ...parseResult.options };
    options.noEmit = true;
    delete options.outDir;
    delete options.declaration;
    delete options.declarationDir;
    delete options.declarationMap;

    return { ...parseResult, options };
}

function getTsConfig(config: Config, api: API): { fileNames: readonly string[]; options: RawCompilerOptions } {
    if (config.tsconfig) {
        return loadTsConfigFile(config.tsconfig, api);
    }

    return {
        fileNames: [],
        options: {
            noEmit: true,
            emitDecoratorMetadata: true,
            experimentalDecorators: true,
            target: ScriptTarget.ES2022,
            module: ModuleKind.CommonJS,
            strictNullChecks: false,
            skipLibCheck: true,
            skipDefaultLibCheck: true,
            esModuleInterop: true,
            types: ["node"],
        },
    };
}

/**
 * Creates the TypeScript program for the given config.
 *
 * The program lives in the compiler process until `program.dispose()` is called or the session is closed.
 *
 * @param config - The generator config.
 * @param api - The TypeScript API session to create the program in. Defaults to a session that is shared by all
 * programs created by this function.
 */
export function createProgram(config: CompletedConfig, api: API = getDefaultApi()): Program {
    // TODO: Switch back to node:fs globSync once Node 20 is EOL (https://github.com/vega/ts-json-schema-generator/issues/2461).
    const rootNamesFromPath = config.path
        ? globSync(normalize(path.resolve(config.path))).map((rootName) => normalize(rootName))
        : [];
    const tsconfig = getTsConfig(config, api);
    const rootNames = rootNamesFromPath.length ? rootNamesFromPath : tsconfig.fileNames;

    if (!rootNames.length) {
        throw new BuildError({
            messageText: "No input files",
        });
    }

    const program = api.createProgram(rootNames, tsconfig.options);

    if (!config.skipTypeCheck) {
        // Same set of diagnostics as `getPreEmitDiagnostics` of the TypeScript 6 API. Declaration diagnostics are
        // not needed because declarations are never emitted, and the program is not created from a config file.
        const diagnostics = sortAndDeduplicateDiagnostics(
            api
                .batch(
                    program.getProgramDiagnostics.gen(),
                    program.getSyntacticDiagnostics.gen(),
                    program.getGlobalDiagnostics.gen(),
                    program.getSemanticDiagnostics.gen(),
                )
                .flat(),
        );

        if (diagnostics.length) {
            // Programs are not garbage collected. They live in the compiler process until they are disposed.
            program.dispose();

            throw new BuildError({
                messageText: "Type check error",
                relatedInformation: [...diagnostics],
            });
        }
    }

    return program;
}
