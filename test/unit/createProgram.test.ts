import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, type TestContext } from "node:test";
import { createProgram } from "../../factory/program";
import { DEFAULT_CONFIG } from "../../src/Config.js";
import { BuildError } from "../../src/Error/Errors.js";

function temporaryProject(t: TestContext, tsconfig: unknown): string {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "tsjsg-"));
    t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
    fs.writeFileSync(path.join(directory, "tsconfig.json"), JSON.stringify(tsconfig));
    fs.writeFileSync(path.join(directory, "main.ts"), "export interface MyObject { a: string }\n");
    return directory;
}

function getDiagnosticCodes(error: unknown): number[] {
    assert.ok(error instanceof BuildError);
    return (error.diagnostic.relatedInformation ?? []).map((diagnostic) => diagnostic.code);
}

describe("createProgram", () => {
    it("resolves a relative tsconfig path for correct @types resolution in monorepos", () => {
        const tsconfig = "test/config/tsconfig-support/tsconfig.json";

        // Preconditions: the tsconfig path must be relative and @types must not
        // exist in the cwd, so that resolution depends on walking up directories
        assert.ok(!path.isAbsolute(tsconfig), "tsconfig path must be relative");
        assert.ok(
            !fs.existsSync(path.join(path.dirname(tsconfig), "node_modules", "@types")),
            "test fixture must not have local @types",
        );

        // Precondition: the tsconfig must explicitly list types, which triggers
        // the bug when the config file path is not resolved to absolute
        const raw = JSON.parse(fs.readFileSync(tsconfig, "utf8"));
        assert.ok(raw.compilerOptions?.types?.length > 0, "tsconfig must explicitly list types");

        using program = createProgram({
            ...DEFAULT_CONFIG,
            type: "MyObject",
            tsconfig,
            skipTypeCheck: false,
        });

        assert.ok(program);
    });

    // The fixture tests use this tsconfig, so it must follow changes of the default options.
    it("compiles the fixtures with the default options without @types/node and the DOM library", () => {
        const config = { ...DEFAULT_CONFIG, path: "test/valid-data/simple-object/main.ts", skipTypeCheck: true };
        using defaults = createProgram(config);
        using fixtures = createProgram({ ...config, tsconfig: "test/tsconfig.fixtures.json" });

        assert.deepStrictEqual(
            { ...fixtures.getCompilerOptions(), configFilePath: undefined },
            { ...defaults.getCompilerOptions(), types: [], lib: ["lib.es2022.d.ts"], configFilePath: undefined },
        );
    });

    it("reports errors in the tsconfig with the type check", (t) => {
        const directory = temporaryProject(t, { compilerOptions: { notAnOption: true }, include: ["main.ts"] });
        const config = { ...DEFAULT_CONFIG, tsconfig: path.join(directory, "tsconfig.json") };

        assert.throws(
            () => createProgram({ ...config, skipTypeCheck: false }),
            (error) => getDiagnosticCodes(error).includes(5023),
        );

        using program = createProgram({ ...config, skipTypeCheck: true });
        assert.ok(program);
    });

    // The CLI uses the tsconfig of the working directory even if `path` is given, like a solution-style tsconfig.
    for (const [name, tsconfig] of Object.entries({
        "no inputs": { compilerOptions: { strict: true }, include: ["missing/*.ts"] },
        "empty files": { files: [] },
        "unknown option": { compilerOptions: { notAnOption: true } },
        "non-composite reference": { files: [], references: [{ path: "./tsconfig.app.json" }] },
    })) {
        it(`ignores tsconfig errors when the path provides the files: ${name}`, (t) => {
            const directory = temporaryProject(t, tsconfig);
            fs.writeFileSync(path.join(directory, "tsconfig.app.json"), JSON.stringify({ include: ["main.ts"] }));

            using program = createProgram({
                ...DEFAULT_CONFIG,
                path: path.join(directory, "main.ts"),
                tsconfig: path.join(directory, "tsconfig.json"),
                skipTypeCheck: false,
            });

            assert.ok(program);
        });
    }
});
