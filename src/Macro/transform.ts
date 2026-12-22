import { statSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import normalizePath from "normalize-path";
import stableStringify from "safe-stable-stringify";
import {
    findAncestor,
    isCallExpression,
    isClassLikeDeclaration,
    isFunctionLikeDeclaration,
    isIdentifier,
    isImportDeclaration,
    isImportSpecifier,
    isStringLiteral,
    isTypeOnlyImportDeclaration,
    isTypeParameterDeclaration,
    isTypeQueryNode,
    isTypeReferenceNode,
    type CallExpression,
    type Identifier,
    type ImportSpecifier,
    type Node,
    type SourceFile,
    type TypeNode,
} from "typescript/ast";
import { SymbolFlags, type API, type Checker, type Program } from "typescript/sync";
import { createFormatter } from "../../factory/formatter.js";
import { createParser } from "../../factory/parser.js";
import { createProgram, getDefaultApi } from "../../factory/program.js";
import { findConfigFile } from "../Cli/findConfigFile.js";
import { DEFAULT_CONFIG, type CompletedConfig, type Config } from "../Config.js";
import { BaseError } from "../Error/BaseError.js";
import { BuildError } from "../Error/Errors.js";
import type { NodeParser } from "../NodeParser.js";
import { SchemaGenerator } from "../SchemaGenerator.js";
import { DefinitionType } from "../Type/DefinitionType.js";
import { getAliasedSymbol, getSymbolAtLocation } from "../Utils/checkerCache.js";
import { getTypeDeclaration } from "../Utils/createTypeFromSymbol.js";
import { getDeclarations } from "../Utils/symbolDeclarations.js";

const MACRO_MODULE = "ts-json-schema-generator/macro";
const MACRO_NAME = "jsonSchema";

/**
 * The options of the generator that apply to a schema that is written into the code. `skipTypeCheck` is `true` by
 * default, as the type check belongs to the editor and to `tsc`. `tsconfig` is the project of the nearest
 * `tsconfig.json` of each file by default.
 */
export type MacroOptions = Omit<Config, "path" | "type" | "tsProgram" | "minify" | "schemaId">;

export interface MacroResult {
    code: string;

    /**
     * The other files that the schemas were created from. When one of them changes, the schemas of this file are
     * outdated.
     */
    dependencies: string[];
}

interface TypeProblem {
    node: Node;
    messageText: string;
}

interface RememberedResult {
    code: string;
    options: string;
    result: MacroResult | undefined;
    /** The time and the size of each dependency when the result was created. */
    stamps: string[];
}

/**
 * The results by file name. A bundler can transform a file again although nothing that its schemas come from has
 * changed: Rolldown transforms every file on each build of its watch mode, and Vite once for each environment.
 */
const remembered = new Map<string, RememberedResult>();

/**
 * The files that a program has read are only kept while a program has them, so the program of a transform lives until
 * the next transform is done. That one is created faster, and its schemas need fewer requests to the compiler: 2148
 * instead of 2834 for the `TopLevelSpec` of vega-lite.
 */
let previousProgram: Program | undefined;

function keepUntilNextTransform(program: Program): Disposable {
    return {
        [Symbol.dispose]() {
            try {
                previousProgram?.dispose();
            } catch {
                // Its session is closed.
            }

            previousProgram = program;
        },
    };
}

function getStamp(fileName: string, before = Infinity): string | undefined {
    const stats = statSync(fileName, { throwIfNoEntry: false });

    return stats && stats.mtimeMs < before ? `${stats.mtimeMs}:${stats.size}` : undefined;
}

function getRemembered(code: string, fileName: string, options: string): RememberedResult | undefined {
    const entry = remembered.get(fileName);

    if (
        entry?.code !== code ||
        entry.options !== options ||
        entry.result?.dependencies.some((dependency, index) => getStamp(dependency) !== entry.stamps[index])
    ) {
        return undefined;
    }

    return entry;
}

function remember(entry: Omit<RememberedResult, "stamps">, fileName: string, started: number): void {
    // A dependency that changed after the transform started may have been read before the change, and its time would
    // say that the result is up to date.
    const stamps = (entry.result?.dependencies ?? []).map((dependency) => getStamp(dependency, started));

    if (stamps.every((stamp) => stamp !== undefined)) {
        remembered.set(fileName, { ...entry, stamps });
    } else {
        remembered.delete(fileName);
    }
}

/**
 * A `tsconfig.json` can have no files of its own and only refer to the projects that have them, like the one that
 * `create-vite` writes. Its options would be the defaults of the compiler, without the `paths` of the project.
 */
function findProjectConfig(fileName: string, api: API): string | undefined {
    const nearest = findConfigFile(dirname(fileName));
    const target = normalizePath(fileName).toLowerCase();

    function parse(configFile: string) {
        const { config } = api.readConfigFile(configFile);
        return config ? api.parseJsonConfigFileContent(config, { configFileName: configFile }) : undefined;
    }

    function hasFile(parsed: ReturnType<typeof parse>): boolean {
        return !!parsed?.fileNames.some((name) => name.toLowerCase() === target);
    }

    const parsed = nearest ? parse(nearest) : undefined;

    if (hasFile(parsed)) {
        return nearest;
    }

    const project = parsed?.projectReferences
        ?.map(({ path }) => (path.endsWith(".json") ? path : join(path, "tsconfig.json")))
        .find((configFile) => hasFile(parse(configFile)));

    return project ?? nearest;
}

function isMacroImport(node: Node): node is ImportSpecifier {
    if (
        !isImportSpecifier(node) ||
        isTypeOnlyImportDeclaration(node) ||
        (node.propertyName ?? node.name).text !== MACRO_NAME
    ) {
        return false;
    }

    const declaration = node.parent.parent.parent;

    return (
        isImportDeclaration(declaration) &&
        isStringLiteral(declaration.moduleSpecifier) &&
        declaration.moduleSpecifier.text === MACRO_MODULE
    );
}

function getMacroCalls(sourceFile: SourceFile, checker: Checker): CallExpression[] {
    const names = new Set<string>();
    const references: Identifier[] = [];

    function visit(node: Node): void {
        if (isMacroImport(node)) {
            names.add(node.name.text);
            return;
        }

        if (isIdentifier(node) && names.has(node.text)) {
            references.push(node);
        }

        node.forEachChild(visit);
    }

    visit(sourceFile);

    if (!references.length) {
        return [];
    }

    // A parameter or a variable can have the name of the import, so the names are not enough.
    const symbols = checker.getSymbolAtLocation(references);
    const calls: CallExpression[] = [];

    for (const [index, reference] of references.entries()) {
        const { parent } = reference;

        if (!getDeclarations(symbols[index]).some(isMacroImport)) {
            continue;
        }

        if (isCallExpression(parent) && parent.expression === reference) {
            calls.push(parent);
        } else if (!isTypeQueryNode(parent)) {
            throw new BuildError({
                messageText:
                    "jsonSchema is replaced where it is called, so it can only be used as a call like " +
                    "jsonSchema<T>() and cannot be passed on",
                node: reference,
            });
        }
    }

    return calls;
}

function getTypeArgument(call: CallExpression): TypeNode {
    const [typeArgument] = call.typeArguments ?? [];

    if (!typeArgument || call.typeArguments?.length !== 1 || call.arguments.length) {
        throw new BuildError({
            messageText: "jsonSchema<T>() takes one type argument and no arguments",
            node: call,
        });
    }

    return typeArgument;
}

function isGeneric(node: Node): boolean {
    return (isFunctionLikeDeclaration(node) || isClassLikeDeclaration(node)) && !!node.typeParameters?.length;
}

/**
 * A type parameter has no type before the code runs, like the `T` of `function f<T>() { return jsonSchema<T>() }`,
 * and a type of a module that was not found is `any`. The schema of both would accept everything, without a word
 * about it.
 */
function findUnknownType(checker: Checker, root: Node, seen = new Set<number>()): TypeProblem | undefined {
    function visit(node: Node): TypeProblem | undefined {
        if (!isTypeReferenceNode(node)) {
            return node.forEachChild(visit);
        }

        // The parser asks for the same symbols afterwards, and they are cached.
        const symbol = getSymbolAtLocation(checker, node.typeName);

        if (symbol && symbol.flags & SymbolFlags.Alias && !getTypeDeclaration(getAliasedSymbol(checker, symbol))) {
            return {
                node,
                messageText:
                    "The module of this type was not found, so its schema would accept everything. Set the " +
                    "`tsconfig` option to the tsconfig.json that this file belongs to",
            };
        }

        for (const declaration of getDeclarations(symbol)) {
            if (isTypeParameterDeclaration(declaration)) {
                // The `U` of `infer U` and the `K` of a mapped type are declared in the type itself.
                if (declaration.pos < root.pos || declaration.end > root.end) {
                    return {
                        node,
                        messageText:
                            "jsonSchema<T>() needs a type that is known before the code runs, and this type depends " +
                            "on a type parameter. Call it where the type is known and pass the schema on",
                    };
                }
            } else if (findAncestor(declaration.parent, isGeneric) && !seen.has(declaration.pos)) {
                // A type that is declared in a generic function can use the type parameters of the function.
                seen.add(declaration.pos);
                const unknown = findUnknownType(checker, declaration, seen);

                if (unknown) {
                    return { ...unknown, node };
                }
            }
        }

        return node.forEachChild(visit);
    }

    return visit(root);
}

/**
 * A root type without a name of its own, like `User[]`, would be a definition that is named after its internal id.
 * It is written into the root of the schema instead.
 */
function inlineUnnamedRoot(parser: NodeParser): NodeParser {
    return {
        createType(node, context, reference) {
            const type = parser.createType(node, context, reference);
            return type instanceof DefinitionType && type.getName() === type.getId() ? type.getType() : type;
        },
    };
}

/**
 * The appended functions need names that the code does not use.
 */
function getUnusedPrefix(code: string): string {
    let prefix = "_$";

    while (code.includes(prefix)) {
        prefix += "$";
    }

    return prefix;
}

/**
 * Replaces every `jsonSchema<T>()` in the code of a TypeScript file with the schema of `T`. The code has to be the
 * content of the file, with its types.
 *
 * Positions in the code stay as they are, so the result needs no source map: each call is replaced with a call of the
 * same length to a function that is appended to the end of the code.
 *
 * @returns `undefined` if there is nothing to replace.
 */
export function transformMacros(code: string, fileName: string, options: MacroOptions = {}): MacroResult | undefined {
    // Most files end here, before the compiler is started.
    if (!/\.[cm]?tsx?$/.test(fileName) || !code.includes(MACRO_MODULE) || !code.includes(MACRO_NAME)) {
        return undefined;
    }

    fileName = resolve(fileName);

    const optionsKey = JSON.stringify(options);
    const entry = getRemembered(code, fileName, optionsKey);

    if (entry) {
        return entry.result;
    }

    try {
        const started = Date.now();
        const result = replaceMacros(code, fileName, options);
        remember({ code, options: optionsKey, result }, fileName, started);

        return result;
    } catch (error) {
        // A bundler and Node.js print the message of an error and not its diagnostic, which has the position.
        if (error instanceof BaseError && error.diagnostic.fileName && error.diagnostic.startPosition) {
            const { fileName: errorFileName, startPosition } = error.diagnostic;
            error.message += `\n    at ${errorFileName}:${startPosition.line + 1}:${startPosition.character + 1}`;
        }

        throw error;
    }
}

function replaceMacros(code: string, fileName: string, options: MacroOptions): MacroResult | undefined {
    // The session of the process, which is left open: starting the compiler takes longer than a transform, and it
    // ends with the process.
    const api = getDefaultApi();
    const config: CompletedConfig = {
        ...DEFAULT_CONFIG,
        skipTypeCheck: true,
        ...options,
        // An option that is set to `undefined` must not turn the tsconfig off.
        tsconfig: options.tsconfig ?? findProjectConfig(fileName, api),
        path: fileName,
    };
    const program = createProgram(config, api);
    // After the schemas were created, also when that fails.
    using _previous = keepUntilNextTransform(program);
    // The name of the file as the compiler writes it.
    const rootFileName = normalizePath(fileName);
    const sourceFile = program.getSourceFile(rootFileName);
    const checker = program.getProject().checker;
    const calls = sourceFile ? getMacroCalls(sourceFile, checker) : [];

    if (!sourceFile || !calls.length) {
        return undefined;
    }

    // The compiler does not keep a byte order mark in the text of the file.
    const offset = code.startsWith("\uFEFF") && !sourceFile.text.startsWith("\uFEFF") ? 1 : 0;

    if (code.slice(offset) !== sourceFile.text) {
        throw new BuildError({
            messageText:
                `The code of "${fileName}" is not the content of the file, so the types of its jsonSchema<T>() ` +
                `calls cannot be read. Put ts-json-schema-generator before everything else that changes the code.`,
        });
    }

    const generator = new SchemaGenerator(
        program,
        inlineUnnamedRoot(createParser(program, config)),
        createFormatter(config),
        config,
    );
    const prefix = getUnusedPrefix(code);

    let result = code;
    let functions = "";

    for (const [index, call] of calls.entries()) {
        const typeArgument = getTypeArgument(call);
        const unknownType = findUnknownType(checker, typeArgument);

        if (unknownType) {
            throw new BuildError(unknownType);
        }

        const start = call.getStart(sourceFile) + offset;
        const end = call.getEnd() + offset;
        const replacement = `${prefix}${index}()`;

        if (replacement.length > end - start) {
            throw new BuildError({
                messageText: "This call is too short to be replaced. Import jsonSchema under a longer name",
                node: call,
            });
        }

        const schema = generator.createSchemaFromNodes([typeArgument]);
        const schemaString = (config.sortProps ? stableStringify(schema) : JSON.stringify(schema))
            // In an object literal, `"__proto__": value` sets the prototype. A quote in a string has a `\` before it,
            // so only keys match.
            ?.replaceAll(/(?<=[{,])"__proto__":/g, '["__proto__"]:');
        // Line breaks stay, so that the lines after the call keep their numbers.
        const padding = code.slice(start + replacement.length, end).replaceAll(/[^\r\n]/g, " ");

        result = result.slice(0, start) + replacement + padding + result.slice(end);
        // A function declaration can be called before the line that declares it, and each call gets its own object.
        functions += `\n/* @__NO_SIDE_EFFECTS__ */ function ${prefix}${index}() { return ${schemaString}; }`;
    }

    return {
        code: result + functions,
        dependencies: [
            ...program
                .getSourceFileNames()
                .filter((dependency) => dependency !== rootFileName && !dependency.includes("/node_modules/")),
            ...(config.tsconfig ? [resolve(config.tsconfig)] : []),
        ]
            // webpack and Rspack only watch a path that is written like the operating system writes it.
            .map((dependency) => normalize(dependency)),
    };
}
