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
import { nodeFs, nodePath } from "../src/Utils/node.js";
import { resolveCompilerPath } from "../src/Utils/resolveCompilerPath.js";

/**
 * Paths and tsconfig files are read from the file system, so only a program that is passed as `tsProgram` works
 * without Node.js, like in a browser.
 */
function getFileSystem(): { fs: NonNullable<typeof nodeFs>; path: NonNullable<typeof nodePath> } {
    if (!nodeFs || !nodePath) {
        throw new BuildError({
            messageText:
                "Source files and tsconfig files can only be read from the file system in Node.js. " +
                "Create the program yourself and pass it as `tsProgram` instead.",
        });
    }

    return { fs: nodeFs, path: nodePath };
}

const defaultApis = new Map<string | undefined, API>();

/**
 * There is one shared session for the compiler of `typescript`, and one for each `compiler` package.
 */
export function getDefaultApi(compiler?: string): API {
    let api = defaultApis.get(compiler);

    if (!api) {
        const tsserverPath = compiler ? resolveCompilerPath(compiler) : undefined;

        try {
            api = new API({ tsserverPath });
        } catch (error) {
            throw new BuildError({
                messageText: `Cannot start the TypeScript compiler: ${error instanceof Error ? error.message : String(error)}`,
            });
        }

        defaultApis.set(compiler, api);
    }

    return api;
}

/**
 * Programs that were created from the shared sessions cannot be used afterwards.
 */
export function closeDefaultApi(): void {
    const apis = [...defaultApis.values()];
    defaultApis.clear();

    for (const api of apis) {
        try {
            api.close();
        } catch {
            // The compiler process is already gone.
        }
    }
}

function loadTsConfigFile(configFile: string, api: API): ParsedCommandLine {
    const { fs, path } = getFileSystem();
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
 * A path without files is an error. The files of the tsconfig would be used instead, which hides a mistyped path or,
 * on the command line, a type name that is not behind `--type`.
 */
function getRootNamesFromPath(patterns: string | string[]): string[] {
    const { fs, path } = getFileSystem();
    const rootNames = [patterns].flat().flatMap((pattern) => {
        const rootName = normalize(path.resolve(pattern));
        // The name of a file can have characters that are special in a glob, like `[id].ts`.
        const matches = fs.existsSync(rootName) ? [rootName] : fs.globSync(rootName).map((match) => normalize(match));

        // An empty path would resolve to the working directory.
        if (!pattern || !matches.length) {
            throw new BuildError({ messageText: `No files match the path "${pattern}"` });
        }

        return matches;
    });

    return [...new Set(rootNames)];
}

/**
 * The program is not garbage collected. It lives in the compiler process until it is disposed, for example with
 * `using program = createProgram(config)`, or until the session is closed.
 *
 * Errors in the tsconfig are reported together with the type check, so `skipTypeCheck` skips them as well. They are
 * only reported if the files come from the tsconfig and not from `path`.
 */
export function createProgram(config: CompletedConfig, api: API = getDefaultApi(config.compiler)): Program {
    const rootNamesFromPath = config.path ? getRootNamesFromPath(config.path) : [];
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
