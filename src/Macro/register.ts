import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { transformMacros } from "./transform.js";

/**
 * `node --import ts-json-schema-generator/register app.ts` replaces the `jsonSchema<T>()` calls of the TypeScript
 * files that Node.js loads. The hook runs before Node.js removes the types.
 */
registerHooks({
    load(url, context, nextLoad) {
        const loaded = nextLoad(url, context);
        const fileName = url.startsWith("file:") ? fileURLToPath(url) : "";

        // Node.js does not run `.tsx` files.
        if (!/\.[cm]?ts$/.test(fileName) || loaded.source === undefined || loaded.source === null) {
            return loaded;
        }

        const code = typeof loaded.source === "string" ? loaded.source : new TextDecoder().decode(loaded.source);
        const result = transformMacros(code, fileName);

        return result ? { ...loaded, source: result.code } : loaded;
    },
});
