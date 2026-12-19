import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - missing-discriminator",
    assertValidSchema("missing-discriminator", "MyType", undefined, {
        validSamples: [{ type: "alpha" }, {}],
        invalidSamples: [{ type: 42 }, { type: true }],
    }),
);
