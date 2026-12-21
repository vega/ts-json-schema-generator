import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #1718 bug: the values of a named type were missing in the allowed values
test(
    "valid-data - discriminator-named-kind",
    assertValidSchema("discriminator-named-kind", "AB", undefined, {
        validSamples: [
            { kind: "a", a: "x" },
            { kind: "A", a: "x" },
            { kind: "b", b: "x" },
        ],
        invalidSamples: [
            { kind: "A", b: "x" },
            { kind: "c", a: "x" },
        ],
    }),
);
