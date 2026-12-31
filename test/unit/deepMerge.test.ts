import { deepMerge } from "../../src/Utils/deepMerge.js";
import Ajv from "ajv";
import { describe, it } from "node:test";
import assert from "node:assert";

describe("deepMerge", () => {
    it("recursively merges object properties and required keys without changing the inputs", () => {
        const a = {
            nested: {
                type: "object" as const,
                additionalProperties: false,
                properties: {
                    left: { type: "string" as const },
                    shared: {
                        type: "object" as const,
                        additionalProperties: false,
                        properties: { value: { type: "number" as const, enum: [1, 2] } },
                    },
                },
                required: ["left"],
            },
        };
        const b = {
            nested: {
                type: "object" as const,
                additionalProperties: false,
                properties: {
                    right: { type: "boolean" as const },
                    shared: {
                        type: "object" as const,
                        additionalProperties: false,
                        properties: { value: { type: "number" as const, enum: [2, 3] } },
                        required: ["value"],
                    },
                },
                required: ["shared", "right"],
            },
        };
        const originals = structuredClone([a, b]);
        const expected = {
            nested: {
                type: "object",
                additionalProperties: false,
                properties: {
                    left: { type: "string" },
                    right: { type: "boolean" },
                    shared: {
                        type: "object",
                        additionalProperties: false,
                        properties: { value: { type: "number", const: 2 } },
                        required: ["value"],
                    },
                },
                required: ["left", "right", "shared"],
            },
        };

        assert.deepStrictEqual(deepMerge(a, b), expected);
        assert.deepStrictEqual(deepMerge(b, a), expected);
        assert.deepStrictEqual([a, b], originals);
    });

    it("keeps nested objects open when either side allows additional properties", () => {
        const a = {
            nested: { type: "object" as const, additionalProperties: false, properties: { a: {} }, required: ["a"] },
        };
        const b = { nested: { type: "object" as const, properties: { b: {} }, required: ["b"] } };
        const expected = { nested: { type: "object", properties: { a: {}, b: {} }, required: ["a", "b"] } };

        assert.deepStrictEqual(deepMerge(a, b), expected);
        assert.deepStrictEqual(deepMerge(b, a), expected);
    });

    it("uses a valid failing schema for an empty enum intersection", () => {
        const properties = deepMerge(
            { value: { type: "string", const: "left" } },
            { value: { type: "string", const: "right" } },
        );

        assert.deepStrictEqual(properties, { value: { not: {} } });
        const validate = new Ajv().compile({ type: "object", properties, required: ["value"] });
        assert.strictEqual(validate({ value: "left" }), false);
        assert.strictEqual(validate({ value: "right" }), false);

        const nested = deepMerge(
            {
                a: {
                    type: "object",
                    additionalProperties: false,
                    properties: { b: { type: "string", const: "x" } },
                    required: ["b"],
                },
            },
            {
                a: {
                    type: "object",
                    additionalProperties: false,
                    properties: { b: { type: "string", const: "y" } },
                    required: ["b"],
                },
            },
        );

        assert.deepStrictEqual(nested, {
            a: {
                type: "object",
                additionalProperties: false,
                properties: { b: { not: {} } },
                required: ["b"],
            },
        });
        const validateNested = new Ajv().compile({ type: "object", properties: nested, required: ["a"] });
        assert.strictEqual(validateNested({ a: { b: "x" } }), false);
        assert.strictEqual(validateNested({ a: { b: "y" } }), false);
    });

    it("merges nested properties named hasOwnProperty", () => {
        const a = { nested: { type: "object" as const, properties: { value: { type: "number" as const } } } };
        const b = { nested: { type: "object" as const, properties: { hasOwnProperty: { type: "string" as const } } } };
        const expected = {
            nested: {
                type: "object",
                properties: { hasOwnProperty: { type: "string" }, value: { type: "number" } },
            },
        };

        assert.deepStrictEqual(deepMerge(a, b), expected);
        assert.deepStrictEqual(deepMerge(b, a), expected);

        assert.deepStrictEqual(
            deepMerge(
                {
                    nested: {
                        type: "object",
                        properties: { hasOwnProperty: { type: "string" as const, enum: ["a", "b"] } },
                    },
                },
                {
                    nested: {
                        type: "object",
                        properties: { hasOwnProperty: { type: "string" as const, enum: ["b", "c"] } },
                    },
                },
            ),
            {
                nested: {
                    type: "object",
                    properties: { hasOwnProperty: { type: "string", const: "b" } },
                },
            },
        );
    });

    it("preserves constrained nested additional properties", () => {
        const mergedEnum = deepMerge(
            {
                nested: {
                    type: "object",
                    additionalProperties: { type: "string", enum: ["x", "y"] },
                    properties: {},
                },
            },
            {
                nested: {
                    type: "object",
                    additionalProperties: false,
                    properties: { fixed: { type: "string", const: "x" } },
                    required: ["fixed"],
                },
            },
        );

        assert.deepStrictEqual(mergedEnum, {
            nested: {
                type: "object",
                additionalProperties: { type: "string", enum: ["x", "y"] },
                properties: { fixed: { type: "string", const: "x" } },
                required: ["fixed"],
            },
        });
        const validateEnum = new Ajv().compile({ type: "object", properties: mergedEnum, required: ["nested"] });
        assert.strictEqual(validateEnum({ nested: { fixed: "x", extra: "y" } }), true);
        assert.strictEqual(validateEnum({ nested: { fixed: "x", extra: "z" } }), false);

        const mergedArray = deepMerge(
            {
                nested: {
                    type: "object",
                    additionalProperties: {
                        anyOf: [{ type: "array", items: { type: "string" } }, { type: "number" }],
                    },
                    properties: {},
                },
            },
            {
                nested: {
                    type: "object",
                    additionalProperties: { type: "boolean" },
                    properties: { fixed: { type: "number" } },
                    required: ["fixed"],
                },
            },
        );

        assert.deepStrictEqual(mergedArray, {
            nested: {
                type: "object",
                additionalProperties: {
                    anyOf: [{ type: "array", items: { type: "string" } }, { type: ["boolean", "number"] }],
                },
                properties: { fixed: { type: "number" } },
                required: ["fixed"],
            },
        });
        const validateArray = new Ajv().compile({ type: "object", properties: mergedArray, required: ["nested"] });
        assert.strictEqual(validateArray({ nested: { fixed: 1, extra: ["ok"] } }), true);
        assert.strictEqual(validateArray({ nested: { fixed: 1, extra: [123] } }), false);

        const mergedConstrainedAnyOf = deepMerge(
            {
                nested: {
                    type: "object",
                    additionalProperties: {
                        anyOf: [{ type: "string" }, { type: "number" }],
                        description: "constrained union",
                    },
                    properties: {},
                },
            },
            {
                nested: {
                    type: "object",
                    additionalProperties: { type: "boolean" },
                    properties: {},
                },
            },
        );

        assert.deepStrictEqual(mergedConstrainedAnyOf, {
            nested: {
                type: "object",
                additionalProperties: {
                    anyOf: [
                        {
                            anyOf: [{ type: "string" }, { type: "number" }],
                            description: "constrained union",
                        },
                        { type: "boolean" },
                    ],
                },
                properties: {},
            },
        });
    });

    it("merges nested patternProperties", () => {
        const pattern = String.raw`^-?[0-9]+(\.[0-9]+)?$`;
        assert.deepStrictEqual(
            deepMerge(
                {
                    nested: {
                        type: "object",
                        additionalProperties: false,
                        patternProperties: { [pattern]: { type: "string", enum: ["a", "b"] } },
                    },
                },
                {
                    nested: {
                        type: "object",
                        additionalProperties: false,
                        patternProperties: { [pattern]: { type: "string", enum: ["b", "c"] } },
                        properties: { fixed: { type: "number" } },
                        required: ["fixed"],
                    },
                },
            ),
            {
                nested: {
                    type: "object",
                    additionalProperties: false,
                    patternProperties: { [pattern]: { type: "string", const: "b" } },
                    properties: { fixed: { type: "number" } },
                    required: ["fixed"],
                },
            },
        );
    });

    it("merges booleans with enums", () => {
        assert.deepStrictEqual(deepMerge({ flag: { type: "boolean", enum: [true] } }, { flag: { type: "boolean" } }), {
            flag: { type: "boolean", const: true },
        });
        assert.deepStrictEqual(
            deepMerge({ flag: { type: "boolean", enum: [true] } }, { flag: { type: "boolean", enum: [true, false] } }),
            { flag: { type: "boolean", const: true } },
        );
    });

    it("merges booleans with const and enum", () => {
        assert.deepStrictEqual(deepMerge({ flag: { type: "boolean", const: false } }, { flag: { type: "boolean" } }), {
            flag: { type: "boolean", const: false },
        });
        assert.deepStrictEqual(
            deepMerge({ flag: { type: "boolean", const: false } }, { flag: { type: "boolean", enum: [true, false] } }),
            { flag: { type: "boolean", const: false } },
        );
    });

    it("merges numbers with enums", () => {
        assert.deepStrictEqual(deepMerge({ flag: { type: "number", enum: [1, 2] } }, { flag: { type: "number" } }), {
            flag: { type: "number", enum: [1, 2] },
        });
        assert.deepStrictEqual(
            deepMerge({ flag: { type: "number", enum: [1, 2, 3] } }, { flag: { type: "number", enum: [1, 3] } }),
            {
                flag: { type: "number", enum: [1, 3] },
            },
        );
        assert.deepStrictEqual(
            deepMerge({ flag: { type: "number", enum: [1, 2] } }, { flag: { type: "number", enum: [1, 3] } }),
            {
                flag: { type: "number", const: 1 },
            },
        );
    });

    it("merges numbers with const and enum", () => {
        assert.deepStrictEqual(deepMerge({ flag: { type: "number", const: 1 } }, { flag: { type: "number" } }), {
            flag: { type: "number", const: 1 },
        });
        assert.deepStrictEqual(
            deepMerge({ flag: { type: "number", enum: [1, 2] } }, { flag: { type: "number", const: 2 } }),
            {
                flag: { type: "number", const: 2 },
            },
        );
    });
});
