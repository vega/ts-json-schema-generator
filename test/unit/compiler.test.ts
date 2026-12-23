import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, type TestContext } from "node:test";
import { version } from "typescript";
import { createGenerator } from "../../factory/generator";
import { closeDefaultApi, createProgram } from "../../factory/program";
import { DEFAULT_CONFIG, type CompletedConfig } from "../../src/Config.js";
import { BuildError } from "../../src/Error/Errors.js";

const config: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: "test/valid-data/interface-recursion/*.ts",
    type: "*",
    skipTypeCheck: true,
};

/**
 * A package with the files that the generator reads from a compiler package. Its directory is used as the name of
 * the package, which `require` resolves like a name.
 */
function compilerPackage(t: TestContext, compilerVersion: string): string {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "tsjsg-compiler-"));
    t.after(() => fs.rmSync(directory, { force: true, recursive: true }));

    fs.mkdirSync(path.join(directory, "lib"));
    fs.writeFileSync(path.join(directory, "package.json"), JSON.stringify({ main: "index.js" }));
    fs.writeFileSync(path.join(directory, "index.js"), `exports.version = ${JSON.stringify(compilerVersion)};`);
    fs.writeFileSync(
        path.join(directory, "lib", "getExePath.js"),
        'exports.default = () => { throw new Error("no binary for this platform"); };',
    );

    return directory;
}

describe("compiler", () => {
    // `typescript` is a compiler package like any other, so this runs the same lookup as a port of the compiler.
    it("generates the same schema with the compiler of a package", () => {
        using expected = createGenerator(config);
        using generator = createGenerator({ ...config, compiler: "typescript" });

        assert.deepStrictEqual(generator.createSchema(config.type), expected.createSchema(config.type));
    });

    for (const [name, getCompiler, message] of [
        ["a package that is not installed", () => "not-an-installed-package", /Cannot find the compiler package/],
        ["a package that is not a compiler", () => "json5", /"json5" is not a TypeScript 7 compiler/],
        [
            "a compiler for another version of TypeScript",
            (t: TestContext) => compilerPackage(t, "0.1.0"),
            /is for TypeScript 0\.1, but ts-json-schema-generator uses TypeScript/,
        ],
        [
            "a compiler without a binary for the platform",
            (t: TestContext) => compilerPackage(t, version),
            /Cannot find the compiler binary of .*: no binary for this platform/,
        ],
    ] as const) {
        it(`rejects ${name}`, (t) => {
            assert.throws(
                () => createGenerator({ ...config, compiler: getCompiler(t) }),
                (error) => error instanceof BuildError && message.test(error.diagnostic.text),
            );
        });
    }

    it("closes the default session of every compiler", () => {
        const programs = [createProgram(config), createProgram({ ...config, compiler: "typescript" })];

        for (const program of programs) {
            assert.ok(program.getSourceFileNames().length > 0);
        }

        closeDefaultApi();

        for (const program of programs) {
            assert.throws(() => program.getSourceFileNames());
        }

        // The next program starts a new session.
        using generator = createGenerator(config);
        assert.ok(generator.createSchema(config.type).definitions);
    });
});
