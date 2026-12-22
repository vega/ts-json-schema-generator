import type { Schema } from "../Schema/Schema.js";

declare const type: unique symbol;

/**
 * A schema that remembers the type it was generated from, so that a validator can narrow to it. The type only exists
 * for the compiler, so a schema from somewhere else is not a `TypedSchema`.
 */
export type TypedSchema<T> = Schema & { readonly [type]: T };

/**
 * The type that a schema of `jsonSchema<T>()` was generated from.
 */
export type InferSchema<S> = S extends TypedSchema<infer T> ? T : never;

/**
 * The schema of `T`. The call is replaced with the schema before the code runs, so it has to be written as a direct
 * call with the type argument, and `jsonSchema` has to be imported by name from this module.
 *
 * This module ends up in the bundle when the bundler keeps the import, so it must not import anything but types.
 */
export function jsonSchema<T>(): TypedSchema<T> {
    throw new Error(
        "jsonSchema<T>() was not replaced with a schema. Add ts-json-schema-generator/plugin (Vite, Rollup, " +
            "Rolldown) or ts-json-schema-generator/loader (webpack, Rspack) to your bundler, or run Node.js with " +
            "--import ts-json-schema-generator/register. Import jsonSchema by name and call it directly.",
    );
}
