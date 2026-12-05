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
    defaultApi ??= new API();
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
 * The program is not garbage collected. It lives in the compiler process until `program.dispose()` is called or the
 * session is closed.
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
            program.dispose();

            throw new BuildError({
                messageText: "Type check error",
                relatedInformation: [...diagnostics],
            });
        }
    }

    return program;
}
