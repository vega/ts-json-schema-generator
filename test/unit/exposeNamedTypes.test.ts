import { createFSBackedSystem, createVirtualTypeScriptEnvironment } from "@typescript/vfs";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import ts from "typescript";
import { createGenerator } from "../../factory/generator";
import type { Config } from "../../src/Config";

it("exposes only the named types when expose is an array", () => {
    const source = `
    export interface Root {
        a: Included;
        b: Excluded;
    }
    interface Included {
        value: string;
    }
    export interface Excluded {
        count: number;
    }
    `;

    const fsMap = new Map<string, string>();
    fsMap.set("/schema.ts", source);

    const system = createFSBackedSystem(fsMap, __dirname, ts);
    const env = createVirtualTypeScriptEnvironment(system, ["/schema.ts"], ts);
    const program = env.languageService.getProgram();
    if (!program) throw new Error("No program");

    const schemaConfig: Config = {
        path: "/schema.ts",
        tsProgram: program,
        expose: ["Root", "Included"],
    };
    const result = createGenerator(schemaConfig).createSchema("Root");

    assert.deepStrictEqual(Object.keys(result.definitions ?? {}).sort(), ["Included", "Root"]);
});

it("CLI --expose accepts comma-separated named types", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tsjsg-expose-"));
    try {
        const filePath = path.join(dir, "types.ts");
        writeFileSync(
            filePath,
            `
            export interface Type1 { a: Type2; b: Type3; }
            interface Type2 { x: string; }
            export interface Type3 { y: number; }
            `,
        );

        const stdout = execFileSync(
            process.execPath,
            [
                path.resolve("dist/ts-json-schema-generator.js"),
                "--path",
                filePath,
                "--type",
                "Type1",
                "--expose",
                "Type1,Type2",
                "--no-type-check",
            ],
            { encoding: "utf8" },
        );
        const schema = JSON.parse(stdout);
        assert.deepStrictEqual(Object.keys(schema.definitions ?? {}).sort(), ["Type1", "Type2"]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
