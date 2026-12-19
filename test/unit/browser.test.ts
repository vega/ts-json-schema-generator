import assert from "node:assert";
import fs from "node:fs";
import { it } from "node:test";
import wasmPackage from "@typescript/typescript-wasip1-wasm/package.json";
import { version } from "typescript";
import { instantiateWasmSync, WasmTransport } from "typescript/wasm";
import { createGenerator, tsApi, type BaseError } from "../../index";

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

    const wasm = fs.readFileSync(require.resolve("@typescript/typescript-wasip1-wasm/lib/tsc.wasm"));

    const { schema, missingType } = withoutNodeProcess(() => {
        const transport = new WasmTransport({ instance: instantiateWasmSync(new WebAssembly.Module(wasm)) });

        transport.setFile("/shared.ts", 'export type Role = "admin" | "user";');
        transport.setFile(
            "/schema.ts",
            `import type { Role } from "./shared";

            export interface MyType {
                /** @minLength 1 */
                name: string;
                role: Role;
                createdAt: Date;
            }`,
        );

        using api = new tsApi.API({ transport });
        using tsProgram = api.createProgram(["/schema.ts"], {});
        using generator = createGenerator({ tsProgram });

        let formatted = "";
        assert.throws(
            () => generator.createSchema("Missing"),
            (error: BaseError) => {
                formatted = error.format();
                return true;
            },
        );

        return { schema: generator.createSchema("MyType"), missingType: formatted };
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
