import { assertValidSchema } from "../../utils";
import { test } from "node:test";

test(
    "valid-data - type-intersection-annotation-override",
    assertValidSchema("type-intersection-annotation-override", "MyType", undefined, {
        validSamples: [{ name: "Ada", package: "A" }],
        invalidSamples: [{ package: "A" }, { name: "Ada!", package: "A" }, { name: "Ada", package: "D" }],
    }),
);
