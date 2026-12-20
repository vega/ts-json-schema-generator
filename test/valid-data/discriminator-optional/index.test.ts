import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-optional",
    assertValidSchema("discriminator-optional", "Member", undefined, {
        validSamples: [
            { kind: "field", name: "x", attribute: "a" },
            { kind: "field", name: "x" },
        ],
        invalidSamples: [
            { kind: "field", name: "x", attribute: 42 }, // present, but not a string
            { kind: "field", name: "x", attribute: null },
            { kind: "field", attribute: "a" }, // missing name
        ],
    }),
);
