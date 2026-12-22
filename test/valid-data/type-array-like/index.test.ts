import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-array-like",
    assertValidSchema("type-array-like", "DataOption", undefined, {
        validSamples: [
            {},
            { data: [1, 2, 3] },
            { data: { length: 2, 0: 1, 1: 2 } },
            { named: { length: 1, 0: 4, name: "a" } },
        ],
        invalidSamples: [
            { data: ["1"] },
            { data: { 0: 1 } },
            { data: { length: 1, 0: "1" } },
            { named: [1, 2, 3] },
            { named: { length: 1, 0: 4 } },
        ],
    }),
);
