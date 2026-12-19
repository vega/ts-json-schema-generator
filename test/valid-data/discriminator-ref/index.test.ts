import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-ref",
    assertValidSchema("discriminator-ref", "AB", undefined, {
        validSamples: [
            { kind: "a", a: "x" },
            { kind: "A", a: "x" },
            { kind: "b", b: "y" },
            { kind: "B", b: "y" },
        ],
        invalidSamples: [
            { kind: "c", a: "x" }, // unknown kind
            { kind: "a", b: "y" }, // kind of A with the shape of B
        ],
    }),
);
