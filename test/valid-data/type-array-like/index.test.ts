import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-array-like",
    assertValidSchema("type-array-like", "DataOption", undefined, {
        validSamples: [{}, { data: [1, 2, 3] }, { plain: [4] }, { named: { name: "a" } }],
        invalidSamples: [
            { data: ["1"] },
            { data: { length: 1, 0: 1 } },
            { plain: { length: 1, 0: 4 } },
            { named: [1, 2, 3] },
            { named: {} },
        ],
    }),
);
