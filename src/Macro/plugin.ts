import { transformMacros, type MacroOptions } from "./transform.js";

/**
 * The part of the plugin context of Rollup, Rolldown and Vite that the plugin uses. Their types are not imported, so
 * that none of them has to be installed.
 */
interface PluginContext {
    addWatchFile(id: string): void;
}

/**
 * A plugin of Rollup, Rolldown and Vite.
 */
export interface JsonSchemaPlugin {
    name: string;
    enforce: "pre";
    transform: {
        order: "pre";
        handler(this: PluginContext, code: string, id: string): { code: string; map: null } | null;
    };
}

/**
 * Replaces the `jsonSchema<T>()` calls of `ts-json-schema-generator/macro` with their schemas. It has to run before
 * the types are removed: `enforce` orders it in Vite, and `order` in Rollup and Rolldown.
 */
export function jsonSchemaPlugin(options: MacroOptions = {}): JsonSchemaPlugin {
    return {
        name: "ts-json-schema-generator",
        enforce: "pre",

        transform: {
            order: "pre",
            handler(code, id) {
                // With `?raw` and `?url`, Vite has replaced the code of the file by the time it gets here.
                if (/[?&](raw|url)\b/.test(id)) {
                    return null;
                }

                // Vite adds a query to the id of some modules, like `?worker`.
                const result = transformMacros(code, id.replace(/[?#].*$/, ""), options);

                if (!result) {
                    return null;
                }

                for (const dependency of result.dependencies) {
                    this.addWatchFile(dependency);
                }

                // The positions of the code did not change.
                return { code: result.code, map: null };
            },
        },
    };
}
