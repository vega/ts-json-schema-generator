import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-indexed-access-record-key",
    assertValidSchema("type-indexed-access-record-key", "Root", undefined, {
        validSamples: [
            { value: true, numeric: false, enumerated: 1 },
            { value: 2, numeric: true, enumerated: true },
        ],
        invalidSamples: [
            { value: "x", numeric: true, enumerated: true },
            { value: true, numeric: 1, enumerated: true },
        ],
    }),
);
