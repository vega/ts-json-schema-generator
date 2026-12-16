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

export function getDefaultApi(): API {
    if (!defaultApi) {
        try {
            defaultApi = new API();
        } catch (error) {
            throw new BuildError({
                messageText: `Cannot start the TypeScript compiler: ${error instanceof Error ? error.message : String(error)}`,
            });
        }
    }

    return defaultApi;
}

/**
 * Programs that were created from the shared session cannot be used afterwards.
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

function getTsConfig(
    config: Config,
    api: API,
): Pick<ParsedCommandLine, "errors"> & {
    fileNames: readonly string[];
    options: RawCompilerOptions;
} {
    if (config.tsconfig) {
        return loadTsConfigFile(config.tsconfig, api);
    }

    return {
        errors: [],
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
 * The program is not garbage collected. It lives in the compiler process until it is disposed, for example with
 * `using program = createProgram(config)`, or until the session is closed.
 *
 * Errors in the tsconfig are reported together with the type check, so `skipTypeCheck` skips them as well. They are
 * only reported if the files come from the tsconfig and not from `path`.
 */
export function createProgram(config: CompletedConfig, api: API = getDefaultApi()): Program {
    // TODO: Switch back to node:fs globSync once Node 20 is EOL (https://github.com/vega/ts-json-schema-generator/issues/2461).
    const rootNamesFromPath = config.path
        ? globSync([config.path].flat().map((pattern) => normalize(path.resolve(pattern)))).map((rootName) =>
              normalize(rootName),
          )
        : [];
    const tsconfig = getTsConfig(config, api);
    const rootNames = rootNamesFromPath.length ? rootNamesFromPath : tsconfig.fileNames;

    if (!rootNames.length) {
        throw new BuildError({
            messageText: "No input files",
        });
    }

    // With `path`, the tsconfig only provides compiler options. The CLI picks up the tsconfig of the working directory
    // in that case too, so errors about its files or references must not fail the build, as in version 2.
    const program = api.createProgram(rootNames, tsconfig.options, {
        configFileParsingDiagnostics: rootNamesFromPath.length ? [] : tsconfig.errors,
    });

    if (!config.skipTypeCheck) {
        const diagnostics = sortAndDeduplicateDiagnostics(
            api
                .batch(
                    program.getConfigFileParsingDiagnostics.gen(),
                    program.getProgramDiagnostics.gen(),
                    program.getSyntacticDiagnostics.gen(),
                    program.getGlobalDiagnostics.gen(),
                    program.getSemanticDiagnostics.gen(),
                )
                .flat(),
        );

        if (diagnostics.length) {
            program.dispose();

            throw new BuildError({
                messageText: "Type check error",
                relatedInformation: [...diagnostics],
            });
        }
    }

    return program;
}
