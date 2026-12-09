import { assertValidSchema } from "../../utils";
import { test } from "node:test";

const valid = {
    middle: ["a", 1, 2, true],
    leading: ["a", "b", 1],
    severalTrailing: ["a", 1, true, null],
    named: ["a", 1, true],
    restRef: ["a", 1, true],
    sameAsRest: ["a", 1, 2],
    uniform: [1, 2],
    trailingRest: ["a", 1, true],
};

test(
    "valid-data - type-tuple-non-trailing-rest",
    assertValidSchema("type-tuple-non-trailing-rest", "MyObject", undefined, {
        validSamples: [
            valid,
            {
                ...valid,
                middle: ["a", true],
                leading: [1],
                severalTrailing: ["a", true, null],
                named: ["a", true],
                restRef: ["a", true],
                sameAsRest: ["a", 1],
                trailingRest: ["a"],
            },
        ],
        invalidSamples: [
            { ...valid, middle: ["a"] },
            { ...valid, middle: [1, true] },
            { ...valid, middle: ["a", "b"] },
            { ...valid, leading: [] },
            { ...valid, leading: [true] },
            { ...valid, severalTrailing: ["a", true] },
            { ...valid, named: [1, true] },
            { ...valid, restRef: ["a", "b", true] },
            { ...valid, sameAsRest: ["a"] },
            { ...valid, uniform: [1] },
            { ...valid, trailingRest: ["a", 1, 2] },
        ],
    }),
);
