import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-tuple-union-rest",
    assertValidSchema("type-tuple-union-rest", "MyObject", undefined, {
        validSamples: [
            { arrays: [1], arrayOrTuple: [1], optional: [1] },
            { arrays: [1, "a", "b"], arrayOrTuple: [1, "a"], optional: [1, "a", "b"] },
            { arrays: [1, true, false], arrayOrTuple: [1, true, false], optional: [1, "a", true] },
        ],
        invalidSamples: [
            { arrays: [1, "a", true], arrayOrTuple: [1], optional: [1] },
            { arrays: [1], arrayOrTuple: [1, true], optional: [1] },
            { arrays: [1], arrayOrTuple: [1], optional: [1, true] },
        ],
    }),
);
