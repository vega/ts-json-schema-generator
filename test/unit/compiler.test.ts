import assert from "node:assert";
import { describe, it } from "node:test";
import { createGenerator } from "../../factory/generator";
import type { Config } from "../../src/Config.js";
import { BuildError } from "../../src/Error/Errors.js";

const config: Config = {
    path: "test/valid-data/interface-recursion/*.ts",
    type: "*",
    skipTypeCheck: true,
};

describe("compiler", () => {
    // `typescript` is a compiler package like any other, so this runs the same lookup as a port of the compiler.
    it("generates the same schema with the compiler of a package", () => {
        using expected = createGenerator(config);
        using generator = createGenerator({ ...config, compiler: "typescript" });

        assert.deepStrictEqual(generator.createSchema(config.type), expected.createSchema(config.type));
    });

    for (const [compiler, message] of [
        ["not-an-installed-package", /Cannot find the compiler package "not-an-installed-package"/],
        ["typescript-6", /"typescript-6" is not a TypeScript 7 compiler/],
    ] as const) {
        it(`rejects ${compiler}`, () => {
            assert.throws(
                () => createGenerator({ ...config, compiler }),
                (error) => error instanceof BuildError && message.test(error.diagnostic.text),
            );
        });
    }
});
