import assert from "node:assert";
import { test } from "node:test";
import { createGenerator } from "../../../factory/generator.js";
import { assertValidSchema } from "../../utils";

test("valid-data - generic-simple", assertValidSchema("generic-simple", "MyObject"));

test("valid-data - generic-simple all", () => {
    using generator = createGenerator({
        path: "test/valid-data/generic-simple/main.ts",
        type: "*",
        expose: "all",
        tsconfig: "test/tsconfig.fixtures.json",
        skipTypeCheck: true,
    });
    const schema = generator.createSchema("*");
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- The JSON form drops `undefined` values, like the schema fixtures.
    assert.deepStrictEqual(JSON.parse(JSON.stringify(schema)), {
        $schema: "http://json-schema.org/draft-07/schema#",
        definitions: {
            MyGeneric: {
                additionalProperties: false,
                properties: {
                    field: {},
                },
                required: ["field"],
                type: "object",
            },
            "MyGeneric<number>": {
                additionalProperties: false,
                properties: {
                    field: {
                        type: "number",
                    },
                },
                required: ["field"],
                type: "object",
            },
            MyObject: {
                additionalProperties: false,
                properties: {
                    value: {
                        $ref: "#/definitions/MyGeneric%3Cnumber%3E",
                    },
                },
                required: ["value"],
                type: "object",
            },
        },
    });
});
