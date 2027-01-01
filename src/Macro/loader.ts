import { transformMacros, type MacroOptions } from "./transform.js";

/**
 * The part of the loader context of webpack and Rspack that the loader uses. Their types are not imported, so that
 * neither of them has to be installed.
 */
interface LoaderContext {
    resourcePath: string;
    addDependency(file: string): void;
    getOptions(): MacroOptions;
    callback(error: null, content: string, sourceMap?: unknown, meta?: unknown): void;
}

/**
 * Replaces the `jsonSchema<T>()` calls of `ts-json-schema-generator/macro` with their schemas. Works as a loader of
 * webpack and Rspack. It has to run before the loader that removes the types, so its rule needs `enforce: "pre"`.
 */
export default function jsonSchemaLoader(
    this: LoaderContext,
    source: string,
    sourceMap?: unknown,
    meta?: unknown,
): void {
    const result = transformMacros(source, this.resourcePath, this.getOptions());

    for (const dependency of result?.dependencies ?? []) {
        this.addDependency(dependency);
    }

    // The positions of the code did not change, so the source map of a loader before this one is still right.
    this.callback(null, result?.code ?? source, sourceMap, meta);
}
