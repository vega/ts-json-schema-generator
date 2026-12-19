import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - discriminator-optional",
    assertValidSchema("discriminator-optional", "Member", undefined, {
        validSamples: [
            { kind: "field", name: "x", attribute: "id" },
            { kind: "field", name: "x" },
        ],
        invalidSamples: [
            { kind: "field", name: "x", attribute: 42 },
            { kind: "field", name: "x", attribute: true },
            { kind: "field", attribute: "id" },
        ],
    }),
);
