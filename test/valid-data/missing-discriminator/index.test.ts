import { assertValidSchema } from "../../utils";
import { test } from "node:test";

// tests #2609 bug: only the presence of the property tells the members apart
test(
    "valid-data - missing-discriminator",
    assertValidSchema("missing-discriminator", "MyType", undefined, {
        validSamples: [{ type: "x" }, {}],
        invalidSamples: [{ type: 1 }, { other: "x" }],
    }),
);
