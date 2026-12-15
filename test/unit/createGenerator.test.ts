import assert from "node:assert";
import { describe, it } from "node:test";
import type { Program } from "typescript/sync";
import { createGenerator } from "../../factory/generator.js";
import { createParser } from "../../factory/parser.js";
import { createProgram } from "../../factory/program.js";
import type { CompletedConfig } from "../../src/Config.js";
import { DEFAULT_CONFIG } from "../../src/Config.js";
import { BuildError } from "../../src/Error/Errors.js";

const config: CompletedConfig = {
    ...DEFAULT_CONFIG,
    path: "test/valid-data/simple-object/main.ts",
    type: "SimpleObject",
    skipTypeCheck: true,
};

describe("createGenerator", () => {
    it("releases the program that it created when it is disposed", () => {
        let program: Program;

        {
            using generator = createGenerator(config);
            program = (generator as unknown as { program: Program }).program;
            assert.ok(program.getSourceFileNames().length > 0);
        }

        assert.throws(() => program.getSourceFileNames(), /snapshot \d+ not found/);
    });

    it("keeps a program that was passed in as tsProgram", () => {
        using tsProgram = createProgram(config);

        {
            using generator = createGenerator({ ...config, tsProgram });
            generator.createSchema(config.type);
        }

        assert.ok(tsProgram.getSourceFileNames().length > 0);
    });

    it("rejects a program from another copy of typescript", () => {
        assert.throws(
            () => createParser({} as Program, config),
            (error) => {
                assert.ok(error instanceof BuildError);
                assert.match(error.message, /copy of "typescript"/);
                return true;
            },
        );
    });
});
