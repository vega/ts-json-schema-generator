import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { it } from "node:test";
import vm from "node:vm";
import wasmPackage from "@typescript/typescript-wasip1-wasm/package.json";
import { buildSync } from "esbuild";
import { version } from "typescript";
import type { BaseError, Schema } from "../../index";

/** What a page does with the library: a program of the WebAssembly build, from files that only exist in memory. */
const page = `
    import { instantiateWasmSync, WasmTransport } from "typescript/wasm";
    import { createGenerator, tsApi } from "./index";

    export function generate(wasm, files, type) {
        const transport = new WasmTransport({ instance: instantiateWasmSync(new WebAssembly.Module(wasm)) });

        for (const [name, content] of Object.entries(files)) {
            transport.setFile(name, content);
        }

        const api = new tsApi.API({ transport });

        try {
            const generator = createGenerator({ tsProgram: api.createProgram(Object.keys(files), {}) });
            return generator.createSchema(type);
        } finally {
            api.close();
        }
    }
`;

type Generate = (wasm: Uint8Array, files: Record<string, string>, type: string) => Schema;

/**
 * A browser does not declare `process`. The callback has to be synchronous, as the other tests share the global.
 */
function withoutNodeProcess<T>(callback: () => T): T {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "process")!;
    delete (globalThis as { process?: unknown }).process;

    try {
        return callback();
    } finally {
        Object.defineProperty(globalThis, "process", descriptor);
    }
}

it("generates a schema in a browser with the WebAssembly build of the compiler", () => {
    assert.strictEqual(
        wasmPackage.version,
        version,
        "The WebAssembly build only works with the same exact version of typescript. Update both together.",
    );

    // The build fails if the library imports a built-in module of Node.js.
    const bundle = buildSync({
        stdin: { contents: page, resolveDir: path.join(__dirname, "../..") },
        bundle: true,
        format: "cjs",
        logLevel: "silent",
        platform: "browser",
        target: "es2022",
        write: false,
    }).outputFiles[0].text;

    const wasm = fs.readFileSync(require.resolve("@typescript/typescript-wasip1-wasm/lib/tsc.wasm"));
    const files = {
        "/shared.ts": 'export type Role = "admin" | "user";',
        "/schema.ts": `import type { Role } from "./shared";

            export interface MyType {
                /** @minLength 1 */
                name: string;
                role: Role;
                createdAt: Date;
            }`,
    };

    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- The function is compiled from the bundle, so only its source says what it takes.
    const load = vm.compileFunction(bundle, ["module"]) as (module: { exports: { generate?: Generate } }) => void;

    const { schema, missingType } = withoutNodeProcess(() => {
        // The library is evaluated in here as well, as it looks for Node.js when it is loaded.
        const module: { exports: { generate?: Generate } } = { exports: {} };
        load(module);
        const generate = module.exports.generate!;

        let formatted = "";
        assert.throws(
            () => generate(wasm, files, "Missing"),
            (error: BaseError) => {
                formatted = error.format();
                return true;
            },
        );

        return { schema: generate(wasm, files, "MyType"), missingType: formatted };
    });

    assert.match(missingType, /Missing/);
    assert.deepStrictEqual(schema, {
        $ref: "#/definitions/MyType",
        $schema: "http://json-schema.org/draft-07/schema#",
        definitions: {
            MyType: {
                additionalProperties: false,
                properties: {
                    name: { minLength: 1, type: "string" },
                    role: { $ref: "#/definitions/Role" },
                    createdAt: { format: "date-time", type: "string" },
                },
                required: ["name", "role", "createdAt"],
                type: "object",
            },
            Role: { enum: ["admin", "user"], type: "string" },
        },
    });
});
