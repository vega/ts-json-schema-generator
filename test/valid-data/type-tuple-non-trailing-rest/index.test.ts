import { test } from "node:test";
import { assertValidSchema } from "../../utils";

test(
    "valid-data - type-tuple-non-trailing-rest",
    assertValidSchema("type-tuple-non-trailing-rest", "MyObject", undefined, {
        validSamples: [
            { middle: ["x", 1, 2, true], leading: ["a", "b", 1] },
            { middle: ["x", true], leading: [1] },
        ],
        invalidSamples: [
            { middle: ["x"], leading: [1] },
            { middle: [1, true], leading: [1] },
            { middle: ["x", true], leading: [] },
        ],
    }),
);
