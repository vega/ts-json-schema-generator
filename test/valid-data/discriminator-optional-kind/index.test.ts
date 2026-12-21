import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #2631 bug: an optional discriminator that is not a literal accepted a value of any type
test(
    "valid-data - discriminator-optional-kind",
    assertValidSchema("discriminator-optional-kind", "Member", undefined, {
        validSamples: [
            { kind: "field", name: "x" },
            { kind: "field", name: "x", attribute: "y" },
        ],
        invalidSamples: [{ kind: "field", name: "x", attribute: 42 }],
    }),
);
